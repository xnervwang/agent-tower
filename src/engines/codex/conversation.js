// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Implements the Conversation of src/engines/contract.js for one Codex thread, which is loaded in its channel's
 * app-server.
 *
 * A message starts a turn with turn/start. A message sent while a turn runs is a follow-up, which goes as Codex's own
 * panel sends one (followUpOf): queued, into Codex's queue for the conversation (thread/queue/add), from which Codex
 * starts each one as a turn of its own once the turn before it has completed; or steered into the running turn
 * (turn/steer). Queue is the default, the setting followUpQueueMode ('queue' or 'steer', from opts.followUp(), as
 * Codex's panel's chatgpt.followUpQueueMode) changes it, and a message's extra.followUp does the other for that one
 * message. The first message's extra.threadName, a name given before the conversation had a thread (firstNameOf), is
 * its title from before the message shows and the name Codex is asked to keep with it (nameFromFirst). A queued
 * message's userMessage comes when its turn starts, as Codex reports the message with the
 * clientUserMessageId it was queued under; until then the queue event lists it, and it can be taken back (unqueue),
 * changed (editQueued), steered into the running turn instead (steerQueued) or put in another order (reorderQueued).
 * Codex keeps the queue with the conversation, so one opened again lists what was left in it. A turn the user stops leaves the rest of the queue
 * paused, as Codex's panel says ("Queue paused because you interrupted"), until resumeQueue() starts it again, a queued
 * message is steered, or a message starts a turn, after which Codex goes on with the queue. A conversation opened again
 * starts its queue (restartQueue) when Codex still holds one with no turn running, as after a window reload cut its
 * turn, unless the user's stop paused it (opts.pausedQueues, paused-queues.js); queued() gives the time a paused queue
 * was paused. Where Codex has no queue, or does not take a message into it or into the running turn, the message
 * waits here and starts the next turn; waiting() lists such messages, each with how many of the messages in Codex's
 * queue were sent before it, and takeBackWaiting() takes one back, as a newer conversation host takes them over from an
 * earlier build's that it stops (src/agent-host/host.js takeBackQueued()). send() resolves with the turnEnd of the turn
 * that took the message, null for a message taken back, and never rejects.
 *
 * An app-server that exits as a message comes, as Codex does a moment after it is told to stop, leaves the turn/start
 * or turn/steer of it unanswered. The message then goes once to the app-server started after it, on which the
 * conversation is resumed first, unless something says the old one took it: a turn began meanwhile, Codex reported its
 * user message item, or the record the new app-server reads (its latest turns) holds a message of its
 * clientUserMessageId, or that record cannot be read. Such a message is not sent again, so that the model never gets it
 * twice, and its turnEnd says why (afterExit): `kept` when Codex reported it or the record holds it, `unsure` when the
 * record cannot be read, for whoever handed the message on (src/delivery-receipt.js).
 *
 * A message steered into the running turn has a userMessageTaken { clientId } once Codex answered its turn/steer
 * (`steerSignal`), and none when it did not: whoever handed it on can tell it is in the turn from one still on its way.
 *
 * Once the engine is closed (opts.engineClosed, its dispose() as the conversation host stops), it stops every
 * app-server, and a message that comes then does not start a turn on one, nor is it steered into the turn that runs:
 * Codex would get it and be gone before it answered, with nothing to say whether it kept it. The message never reaches
 * Codex, and its turnEnd says the engine was closed. A turn/start or turn/steer sent before that, which its app-server
 * exited without answering as the engine stopped it, did reach Codex, which may have kept it: send() then gets no end,
 * as for a turn that began there before it exited, and whoever holds the conversation decides
 * (src/delivery-receipt.js cancel).
 *
 * A message this conversation sends is shown at once, its userMessage carrying `clientId`, the clientUserMessageId it
 * goes to Codex with, and no `messageId`: Codex names the record it keeps the message under only once a turn takes the
 * message up, reporting its userMessage item with that clientUserMessageId. A `userMessageRecorded` event { clientId,
 * messageId } then gives that record, once for each message, and the page's row of the message takes it, as a replayed
 * message's row has it (chat/src/ui/view-model.js): rewinding, editing and the bookmarks a tab opened again carries go by
 * it. A message Codex started from its queue comes with its record already.
 *
 * A model, effort, speed (serviceTier), plan mode or approval mode picked here goes to Codex's settings for the
 * conversation at once with thread/settings/update, as Codex's panel sends it (updateSettings), also while a turn runs,
 * for the turns after it; the model and effort go with each turn/start as well. An app-server without
 * thread/settings/update has each pick go with the next turn/start instead, and is not asked again (noSettingsUpdates):
 * until an app-server has answered one, the picks made while the first is on its way, in any conversation opened in
 * it, wait for its answer, as Codex's panel sends a thread's settings updates one after another (askSettings).
 * Until Codex takes a pick, the pick is kept in `held`: what Codex reports of the conversation's settings meanwhile
 * does not undo it, and the engine keeps it past this object (held-settings.js). When a conversation that the
 * conversation host closed while no window showed it is opened again, it shows the pick and its next turn/start
 * carries it (heldAgain).
 *
 * The approval modes are those of Codex's own panel (MODES),
 * each a permission profile with an approval policy and a reviewer of approvals: a conversation is started in one
 * (index.js), a change of mode goes to Codex's settings for the conversation with thread/settings/update, which Codex
 * keeps with it, and a conversation opened again is in the mode its settings give (modeOf), as Codex reports them;
 * settings that match none of the modes are Custom, as config.toml or another client set them. An app-server without
 * thread/settings/update gets the mode with each turn/start instead.
 *
 * Plan mode is Codex's collaboration mode `plan`, one of the presets of collaborationMode/list (the option
 * collaborationMode): Codex works out a plan, which comes as a `plan` item, before it changes anything. As Codex's panel
 * does it, a change goes to the conversation's settings at once, each turn in plan mode carries the mode with the model
 * and effort picked here, the first turn after it carries the default mode, and a conversation opened again is in the
 * mode Codex reports for it. implementPlan() leaves plan mode and asks Codex to carry the plan out.
 *
 * Approval requests and questions from the app-server wait for
 * respondPermission() and respondQuestion(); serverRequest/resolved settles one that was answered elsewhere.
 * respondPermission() can deny one of this conversation's own requests with a message telling Codex what to do instead
 * (its third argument). Codex's answer to a request has no field for it, so tellInstead sends it as a user message
 * right after the denial. The page shows it once, like a message typed in the box. Codex
 * asking to approve an MCP tool's call comes as an elicitation and goes to the page as a permission request, as does
 * an MCP server asking the user to open a web page (src/engines/codex/approvals.js). On the third command, file change
 * or permission request allowed by hand while the conversation is in Codex's default mode (`auto`: Ask for approval in
 * the workspace sandbox), an `other` row of kind autoReviewNudge suggests Approve for me, as Codex's panel does
 * (nudgeCounts). The requests of its sub-agents do not count, and neither do those allowed in Codex's Read only or
 * granular mode, which also show as Ask for approval (a conversation runs in Read only, for one, while the Windows
 * sandbox is not set up). None is counted while the suggestion stands. Once dismissNudge() says it was answered,
 * or it is withdrawn as the conversation goes on in another app-server (serverChanged), its row comes again marked
 * `withdrawn`, for the page to take its card away, and the count starts over; dismissNudge(true) (Keep manual
 * approvals) ends the counting. holdsAutomaticTurns() is true while that suggestion stands, until the mode changes,
 * the user sends a message, or the suggestion is answered or withdrawn: Codex's panel defers its automatic turns then.
 * A notice (sendNotice) and a wake-up (wakeup.js) are still sent when due, since neither is the user's message nor
 * needs the suggestion answered.
 *
 * A turn that failed in a way Codex's panel offers to resume (resumableOf) ends with its error's `resumable` set, live
 * and replayed; one the user stopped ends 'aborted'. resumeInterrupted() then starts a turn with no input of trigger
 * resume_interrupted_task, as that panel's Resume does, and resumeTurn({ turnTrigger }) one of another trigger. A
 * conversation whose history Codex cannot read gives a `historyFailed` event before history() or reload() rejects, for
 * the page's Couldn't load messages.
 *
 * A long conversation is read from its end, as Codex's panel reads it (history-read.js readLatest): history() and
 * reload() give its newest turns, after an earlierHistory event { before } while it has turns before them, and
 * history({ before }) gives the turns before that point in the same way, for the page's older messages (contract.js).
 * A turn given once is not given again: a page whose place no longer holds older turns comes back empty. A fork's row
 * that says where it goes on from its source is in the page that holds its first own turn (forked.js).
 *
 * Questions Codex leaves in a reply (request_user_input_async, an `other` event of kind agentMessage) are answered into
 * the turn that asked while it runs, from Codex's card (answerQuestions), and once it has ended by the user's next
 * message, which may come long after the turn: from the turn's end until then the conversation waits for a question
 * with no turn running; while the turn runs it is not waiting. Each turnEnd in that time carries `waitingFor: 'question'`, also that of a turn
 * Codex or this extension starts without a message of the user's, such as a goal's next turn or a notice; `status` is
 * 'waiting' and `waitingKind` 'question', and `turnRunning` says that no turn runs, so that nothing needs Codex to stay
 * up for it. A message of the user's ends the wait, sent here or in another client, as does reading the conversation
 * again to find that one has.
 *
 * A command Codex runs through its unified exec can outlive its turn: when the model stops waiting on it, the turn ends
 * with the command's item started and not completed, and its item/completed comes when the process exits, with the
 * turnId of the turn that is over. Such a command is a `background` event, 'running' just before its turn's turnEnd and
 * 'done' once it exits; its late end is the toolResult of the call already drawn, never a new call, which would start a
 * turn on the page that no turnEnd closes. A command from another source that is still open when its turn ends is not
 * counted as one: its row ends with the turn, and its late item/completed gives that row its result. Codex lists the
 * commands it runs on with thread/backgroundTerminals/list, which is read when a turn ends with a command still open
 * (and would include that command if Codex kept it running); it stops one with thread/backgroundTerminals/terminate and
 * all of them with thread/backgroundTerminals/clean. They run inside the app-server, so one that exits takes them with
 * it. Like Codex's panel, abort() stops the turn and leaves them running; with no turn running it stops them all.
 *
 * While the turn runs, a `runningInTurn` event counts its unified exec commands (items of source unifiedExecStartup)
 * started and not completed, each time that number changes, and gives 0 just before its turnEnd: no row is drawn for
 * it, and the background pill adds it to the terminals it counts. The commands its sub-agents run are `background`
 * events from their start (subagent-work.js), so they are not in it.
 *
 * sendNotice(text) starts a turn the user did not ask for, to tell the model something an extension saw, such as a
 * detached command's end (src/engines/codex/background.js): its text is a `synthetic` userMessage that comes before the
 * turnStart, which is `unsolicited`, live and when the conversation is replayed. The page draws a turn that a message
 * starts with that message, not with the line it gives a turn Codex starts on its own for a goal.
 */
const fs = require('fs');
const { randomUUID } = require('crypto');
const { createLiveMapper, historyEvents, errorOf, userInputOf, diffOfChange, toolResultOf, subagentEventsOf } = require('./mapper');
const { commandChoicesOf, approvalCommandOf, fileChoicesOf, PERMISSION_CHOICES, permissionActionsOf, permissionPathsOf, permissionWords, questionWaitOf, modelLabel, userInputFormOf } = require('./native');
const { suggestionOf } = require('./tool-suggestion');
const { mcpApprovalOf, urlRequestOf, createNudge, settingsAskOf } = require('./approvals');
const review = require('./review-init');
const { readWhole, readLatest, readBefore, cursorAt } = require('./history-read');
const { forkOf, firstOwnOf, markFork } = require('./forked');
const { filesHead, mentionsOf, requestOf, wordsOf, goalShown } = require('./mapper');
const { refusal: folderRefusal } = require('./no-folder');
/* What send() answers a conversation made for a page that waits for its first message (opts.standby), whose window
   starts a conversation of its own for that message: nothing reaches Codex. */
const STANDBY_REFUSAL = 'This conversation has no thread yet: its first message starts a new conversation';
const standbyRefusal = (at) => ({ type: 'turnEnd', turnId: '', reason: 'error', at, error: { kind: 'unavailable', message: STANDBY_REFUSAL, standby: true } });
const { mcpServerTitleOf } = require('./items');
const pasted = require('./pasted');
const documents = require('./documents');
const firstTitle = require('./first-title');
const { stopChild } = require('./subagent-stop');
const { effortAfterPick } = require('./effort-pick');
const { notLoaded } = require('./unstarted');
const { CLOSED, NO_ANSWER } = require('./rpc');
const { filesOf, legacyFilesOf } = require('./edit-files');
const permissionPicks = require('./permission-picks');
const { withEnd } = require('../../../chat/src/notices');
const { createQuietTurn } = require('../../../chat/src/host/quiet-turn');
const { lineScript } = require('../../../chat/src/host/shell-calls');
const turnFigures = require('./turn-figures');
const { createLiveOutput } = require('./live-output');
const { isTimerMessage } = require('../../../chat/src/timer-line');

/* The approval modes of Codex's own panel, with its words. */
const MODES = Object.freeze([
  { value: 'ask', name: 'Ask for approval', description: 'Always ask to edit external files and use the internet' },
  { value: 'auto-review', name: 'Approve for me', description: 'Only ask for actions detected as potentially unsafe' },
  { value: 'full-access', name: 'Full access', description: 'Unrestricted access to the internet and any file on your computer' },
]);
/* Offered while the conversation's settings match none of MODES. */
const CUSTOM = Object.freeze({ value: 'custom', name: 'Custom (config.toml)', description: 'Uses permissions defined in config.toml' });
/* Each mode's settings, as Codex's panel sends them: `permissions` names one of Codex's built-in permission profiles.
   Codex keeps a profile given so with the conversation, and a legacy sandbox given instead only while it is loaded. */
const MODE_SETTINGS = Object.freeze({
  ask: Object.freeze({ permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user' }),
  'auto-review': Object.freeze({ permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' }),
  'full-access': Object.freeze({ permissions: ':danger-full-access', approvalPolicy: 'never', approvalsReviewer: 'user' }),
});
/* The modes of Ask for approval and Approve for me. Where the mode picked last on this machine and a conversation's own
   are both among them, Codex's composer shows the conversation's own (keptOver); Full access picked last still stands
   in for either. */
const ASKING_MODES = new Set(['ask', 'auto-review']);
const PROFILE_SANDBOX = Object.freeze({
  ':read-only': { type: 'readOnly', networkAccess: false },
  ':workspace': { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
  ':danger-full-access': { type: 'dangerFullAccess' },
});
const COMMANDS = Object.freeze([{ name: 'compact', description: 'Summarize the conversation to free context' }]);
const COMPACT_IN_TURN = 'Wait for the turn to end before compacting the conversation.';
/* What a caller may say started a turn (TurnStartParams.turnTrigger), such as implement_todo. */
const TRIGGER = /^[a-z][a-z0-9_]{0,63}$/;
/* Offered in a git repository, and in a folder of a project (review-init.js), as Codex's panel offers them. */
const REVIEW_COMMAND = Object.freeze({ name: 'review', description: 'Review uncommitted changes or compare against a branch' });
const INIT_COMMAND = Object.freeze({ name: 'init', description: 'Create an AGENTS.md file with instructions for Codex' });
/* The tiers of a model family, lowest first: a change up them, or to a later version of the family, is an upgrade. */
const TIERS = Object.freeze(['luna', 'terra', 'sol']);
const FAMILY = /^([a-z][a-z0-9-]*?)-(\d+(?:\.\d+)*)(?:-|$)/i;
/* Whether `to` is an upgrade of `from`, as Codex's panel judges it before it says a model changed. */
function isUpgrade(from, to) {
  if (from === to) return false;
  const v = (m) => { const x = FAMILY.exec(m); return x ? { family: x[1].toLowerCase(), parts: x[2].split('.').map(Number) } : null; };
  const a = v(from);
  const b = v(to);
  if (a && b && a.family === b.family) {
    for (let i = 0; i < Math.max(a.parts.length, b.parts.length); i++) {
      const d = (b.parts[i] || 0) - (a.parts[i] || 0);
      if (d) return d > 0;
    }
  }
  const tier = (m) => { const words = m.toLowerCase().split(/[^a-z0-9]+/); const t = TIERS.filter((x) => words.includes(x)); return t.length === 1 ? t[0] : null; };
  const ta = tier(from);
  const tb = tier(to);
  return !!ta && !!tb && TIERS.indexOf(tb) > TIERS.indexOf(ta);
}
/* Settings as Codex's panel sends them ({ permissions, approvalPolicy, approvalsReviewer }), as a policy (policyOf in
   index.js); and the same for the settings of a mode. */
const policyOfSettings = (s) => (s ? { approvalPolicy: s.approvalPolicy, sandbox: { ...PROFILE_SANDBOX[s.permissions] }, approvalsReviewer: s.approvalsReviewer, profile: s.permissions } : null);
const policyOfMode = (m) => policyOfSettings(MODE_SETTINGS[m]);
/* Codex's Read only mode, as its composer sends it for a turn while the Windows sandbox is not set up. */
const SANDBOX_READ_ONLY = Object.freeze({ permissions: ':read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user' });
/* Codex's modes (permission-picks.js agentModeOf) as the modes here: its read-only, default and granular modes are
   Ask for approval, as Codex's menu names them. */
const TOWER_MODE = Object.freeze({ 'read-only': 'ask', auto: 'ask', granular: 'ask', 'guardian-approvals': 'auto-review', 'full-access': 'full-access', custom: 'custom' });
/*
 * The mode of a conversation whose settings Codex reports as `policy` ({ approvalPolicy, sandbox, approvalsReviewer,
 * profile }), as Codex's composer reads them: the sandbox with the policy and reviewer of a mode, whatever the
 * built-in profile (whose sandbox stands in where Codex reported none). Settings of no mode are 'custom'; no policy at
 * all is null.
 */
function modeOf(policy) {
  if (!policy || typeof policy !== 'object' || !policy.approvalPolicy) return null;
  const m = codexModeOf(policy);
  return m ? TOWER_MODE[m] : 'custom';
}
/* Codex's own name for the mode of settings `policy`, worked out as in modeOf() (permission-picks.js agentModeOf):
   'read-only', 'auto', 'granular', 'guardian-approvals', 'full-access' or 'custom'; null for no policy. */
function codexModeOf(policy) {
  if (!policy || typeof policy !== 'object' || !policy.approvalPolicy) return null;
  const sandbox = policy.sandbox && typeof policy.sandbox === 'object' ? policy.sandbox : PROFILE_SANDBOX[policy.profile] || null;
  return permissionPicks.agentModeOf({ approvalPolicy: policy.approvalPolicy, approvalsReviewer: policy.approvalsReviewer || 'user', sandbox });
}
const DECISION = { allowOnce: 'accept', allowSession: 'acceptForSession', deny: 'decline' };
/* Codex's first protocol, which some builds still use for a few approvals. Its denial is an object carrying the text
   the model is told; a bare 'denied' is not one of its decisions. */
const LEGACY_DENIED = Object.freeze({ denied: Object.freeze({ rejection: 'The user denied this request.' }) });
const LEGACY_DECISION = { allowOnce: 'approved', allowSession: 'approved_for_session', deny: LEGACY_DENIED };
const METHOD_NOT_FOUND = -32601;
/* Longest deny message, in characters; the page's box has the same limit (chat/media/chat.js DENY_MAX). */
const MAX_INSTEAD = 4000;

const DIFF_FILE_MAX = 2 * 1024 * 1024;
const readSmall = (file) => (fs.statSync(file).size > DIFF_FILE_MAX ? null : fs.readFileSync(file, 'utf8'));

const modelIdOf = (m) => (typeof m === 'string' ? m.replace(/^codex\//, '') : m && (m.invokeId || String(m.id || '').replace(/^codex\//, ''))) || '';

/* How the text of a notice from sendNotice() begins, so that a replay tells it from a message the user wrote. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
/* The turns kept as ended, against items that come after their turn/completed, and the commands kept as ended, against
   a list of background terminals Codex wrote before one of them exited. */
const ENDED_KEPT = 50;
/* Events after which a conversation waiting to leave its app-server checks again (relaunchNow): its
   turn's end, the end of a background terminal or a sub-agent, or an answered request. */
const RELAUNCH_AFTER = new Set(['turnEnd', 'background', 'subagent', 'permissionSettled', 'questionSettled']);
/* How often such a conversation reads its background terminals again. */
const RELAUNCH_LOOK_MS = 15000;
/* Events after which the checkpoint is written again soon (index.js): what changes between turns. */
const SAVE_SOON_AFTER = new Set(['background', 'subagent', 'title', 'queue', 'userMessageRecorded']);
const GONE_KEPT = 200;
/* Pages of thread/backgroundTerminals/list read at most. */
const TERMINAL_PAGES = 5;
/* Pages of a conversation's sub-agents (thread/list) read at most when it is stopped. */
const SUBAGENT_PAGES = 5;
/* An app-server that does not have a method answers with one of these. */
const UNKNOWN_METHOD = /unknown (?:method|variant)|method not found/i;
const unknownMethod = (e) => !!e && (e.code === -32601 || UNKNOWN_METHOD.test(String(e.message || '')));
/* The app-servers that answered they have no thread/settings/update; no conversation opened in one asks it again, as
   Codex's panel remembers this for its connection (noSettingsUpdates). */
const noSettingsUpdate = new WeakSet();
/* The app-servers that answered a thread/settings/update, and for each one that has not answered one yet, the first
   on its way, which the ones made meanwhile wait for (askSettings). */
const settingsUpdateAnswered = new WeakSet();
const settingsUpdateAsked = new WeakMap();
const keyable = (s) => !!s && (typeof s === 'object' || typeof s === 'function');
/* The latest turns of Codex's record read for a message sent as an app-server exited (recordHolds). */
const RECORD_TURNS = 5;
/* What the turnEnd of a message whose request failed as `e` says of it beside the error: Codex has it all the same
   (`kept`), or whether it has it is not known (`unsure`), as afterExit found; nothing for any other error. */
const keptOf = (e) => (e && e.kept === true ? { kept: true } : e && e.unsure === true ? { unsure: true } : {});
/* The turnEnd error of a message that came once the engine was closed (opts.engineClosed), in the engine's words for
   an app-server asked for then (index.js server()). */
const ENGINE_CLOSED = 'The Codex engine has been closed';
const posMs = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
/* The failures after which Codex's panel offers to resume a turn, by Codex's error info, and the words of an `other`
   one that does: a model or a stream that was busy for a moment, not a limit of the account. */
const RESUMABLE_ERRORS = Object.freeze(['serverOverloaded', 'policyCapacityUnavailable', 'internalServerError']);
const RESUMABLE_TRANSPORT = Object.freeze(['httpConnectionFailed', 'responseStreamConnectionFailed', 'responseStreamDisconnected', 'responseTooManyFailedAttempts']);
const BUSY_WORDS = /\bmodel\s+is\s+temporarily\s+unavailable\b|^stream\s+disconnected\s+before\s+completion:\s*we['’]re\s+currently\s+processing\s+too\s+many\s+requests\b/i;
const LIMIT_WORDS = /\b(?:usage|quota|rate[\s_-]+limit(?:s|ed|ing)?|billing|credits?)\b/i;
/* Whether a turn Codex reports as `turn` (its status and error) can be resumed with an empty turn, as Codex's panel
   judges it: one the user stopped, or one that failed for a reason that may pass. */
function resumableOf(turn) {
  const t = turn && typeof turn === 'object' ? turn : {};
  if (t.status === 'interrupted') return true;
  if (t.status !== 'failed' || !t.error || typeof t.error !== 'object') return false;
  const info = t.error.codexErrorInfo;
  const message = String(t.error.message || '');
  if (typeof info === 'string') return RESUMABLE_ERRORS.includes(info) || (info === 'other' && !LIMIT_WORDS.test(message) && BUSY_WORDS.test(message));
  return !!info && typeof info === 'object' && RESUMABLE_TRANSPORT.some((k) => k in info);
}
/* The clientUserMessageIds of messages whose userMessage was given, kept at most. */
const ECHOED_KEPT = 200;
/* The client time context Codex's panel gives with each message: the reader's time zone and date there, which the
   model is to use for dates and times in place of the machine's. A zone Intl does not know is Etc/UTC, as there. */
const TIME_CONTEXT_KEY = 'codex_apps_client_time_context';
function clientTimeText(zone, now = new Date()) {
  const dateIn = (z) => {
    const parts = new Intl.DateTimeFormat('en-US', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: z }).formatToParts(now);
    const part = (t) => (parts.find((x) => x.type === t) || {}).value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  let z = String(zone || 'Etc/UTC');
  let date;
  try { date = dateIn(z); } catch (_) { z = 'Etc/UTC'; date = dateIn(z); }
  return `<timezone>${z}</timezone>\n<current_date>${date}</current_date>\nUse this client time context for user-facing dates, times, and schedules instead of the execution host's timezone and current date.`;
}

/* A message's UserInput with `text` in place of its words, as Codex's panel edits one: the first text keeps what comes
   before its last "## My request:" (or "## My request for Codex:", as Codex's own page wrote it), the files and the
   IDE's context, and everything else the message carried stays as it was. */
function editedInput(content, text) {
  const words = String(text == null ? '' : text);
  const list = Array.isArray(content) ? content.map((c) => (c && typeof c === 'object' ? { ...c } : c)) : [];
  const at = list.findIndex((c) => c && c.type === 'text');
  if (at < 0) return [{ type: 'text', text: words, text_elements: [] }, ...list];
  const old = String(list[at].text || '');
  const heads = [...old.matchAll(/^## My request(?: for Codex)?:/gm)];
  const head = heads.length ? heads[heads.length - 1] : null;
  list[at] = { type: 'text', text: head ? `${old.slice(0, head.index)}${head[0]}\n${words}` : words, text_elements: [] };
  return list;
}

/* A message's images and files, as send()'s extra gives them, from the UserInput Codex keeps of it. */
function extraOf(input) {
  const images = [];
  const files = [];
  for (const c of Array.isArray(input) ? input : []) {
    if (!c || typeof c !== 'object') continue;
    const named = c.type === 'text' ? mentionsOf(c.text) : null;
    if (named) { files.push(...named.files.map((f) => ({ path: f.path, name: f.name, ...(f.startLine ? { startLine: f.startLine, endLine: f.endLine } : {}) }))); continue; }
    const m = c.type === 'image' && typeof c.url === 'string' ? /^data:([^;,]+);base64,(.*)$/s.exec(c.url) : null;
    if (m) images.push({ mediaType: m[1], data: m[2] });
    else if ((c.type === 'mention' || c.type === 'skill') && c.path) files.push({ path: String(c.path), ...(c.name ? { name: String(c.name) } : {}) });
    else if (c.type === 'localImage' && c.path) files.push({ path: String(c.path) });
  }
  return { images, files };
}

/* The process of `procs` (commandProcesses() of src/engines/codex/background.js) that runs `script`, a command Codex left
   running, or 0: the oldest not `taken` whose command line is the script or ends with it, as Codex runs one under a shell
   (`/bin/bash -c <script>`) or its sandbox. */
function pidOfCommand(script, procs, taken) {
  const want = String(script || '');
  if (!want) return 0;
  const p = (Array.isArray(procs) ? procs : []).find((x) => x && !taken.has(x.pid) && Array.isArray(x.argv)
    && (x.argv[x.argv.length - 1] === want || x.argv.join(' ') === want));
  return p ? p.pid : 0;
}

/* The script of a command line Codex wraps in a shell, as Codex's own list of background terminals shows it: the one
   after `/bin/bash -lc` on Linux and macOS, or after the PowerShell program's -Command on Windows, as the conversation
   host reads it out of the line (chat/src/host/shell-calls.js lineScript()); any other command line as it is. */
function scriptOf(command) {
  const cmd = String(command || '');
  const run = lineScript(cmd);
  return run ? run.text : cmd;
}

/* A pending question's fields for refreshWaiting(): one answered without the user when nobody does does not make the
   conversation wait, and Codex asking to approve an MCP tool's call waits for a permission, though it comes as a
   question. */
const waitOf = (w) => ({ ...(w.blocking === false ? { blocking: false } : {}), ...(w.approval ? { waitKind: 'permission' } : {}) });
/* What a question event says of how it waits (native.js questionWaitOf): `blocking: false`, with `autoResolveMs`, for
   one answered without the user when that time is up, which the conversation does if Codex has not; `approval` for an
   MCP tool's call to approve. An ordinary question carries neither. */
const questionFields = (w) => ({ ...(w.blocking === false ? { blocking: false, ...(w.autoResolveMs ? { autoResolveMs: w.autoResolveMs } : {}) } : {}),
  ...(w.approval ? { approval: { ...w.approval } } : {}) });

/* A replay's notices from sendNotice(): the user message that begins with NOTICE_HEAD is synthetic, and the turn it
   starts is unsolicited and comes after it, as they were live. */
function markNotices(events) {
  const out = events.slice();
  let start = -1;
  let first = false;
  for (let i = 0; i < out.length; i++) {
    const ev = out[i];
    if (ev.type === 'turnStart') { start = i; first = true; continue; }
    if (ev.type !== 'userMessage' || ev.synthetic) continue;
    if (typeof ev.text === 'string' && ev.text.startsWith(NOTICE_HEAD)) {
      out[i] = { ...ev, synthetic: true };
      if (first && start >= 0) {
        const [notice] = out.splice(i, 1);
        out.splice(start, 0, notice);
        out[start + 1] = { ...out[start + 1], unsolicited: true };
      }
    }
    first = false;
  }
  return out;
}

/*
 * A replay's questions in a reply (see the head of this file): from the turnEnd of the turn that asked until the user's
 * next message each turnEnd carries waitingFor 'question', a synthetic message (a notice, a hook's prompt) answering
 * nothing. `open` says whether the last ones still wait; `asked`, whether the replay ends inside a turn still in
 * progress (no turnEnd after them) that asked them and that no message of the user's has answered since, which do not
 * wait yet: they are answered into that turn.
 */
function markAsks(events) {
  let asked = false;
  let open = false;
  const out = events.map((ev) => {
    if (ev.type === 'other' && ev.kind === 'agentMessage' && ev.detail && Array.isArray(ev.detail.questions) && ev.detail.questions.length) asked = true;
    else if (ev.type === 'userMessage' && !ev.synthetic) { asked = false; open = false; }
    else if (ev.type === 'turnEnd') {
      if (asked) { open = true; asked = false; }
      if (open) return { ...ev, waitingFor: 'question' };
    }
    return ev;
  });
  return { events: out, open, asked };
}

/*
 * opts: server (the app-server handle), thread (the Thread of thread/start or thread/resume), policy (the
 * { approvalPolicy, sandbox } the same answer gave), existing (the thread was
 * resumed, so Codex has it on disk), model, effort, models() (the entries of model/list), listModels() (Promise of the
 * ModelInfo[] of the models its channel's Codex lists, read when not kept: listModels), channel and channels() (the
 * channel it runs on and every channel's name), moveTo(name, { persisted }) (resolves with the new channel's handle,
 * or rejects; while it runs, the requests the conversation makes wait for it), reattach() (resolves with a new handle after the app-server exited),
 * relaunch({ persisted }) (resolves with the handle of the app-server its channel starts now, once the one it is loaded
 * in takes no new turn: _relaunch()) and startsOnWay(s) (how many requests that start a turn of it are on their way to
 * handle `s`), onDispose(id), readFile(path), now,
 * log; windowSent (the model_context_window given to Codex as it loaded the thread, 0 for none) and windowNow() (the
 * window Codex works with for it, 0 when not known: page-info.js); keepMode(mode) and keptMode() (the approval mode picked
 * last on this machine, for new conversations and in place of an open one's own: keptOver); collaborationModes() (Codex's presets, [{ name, mode }], [] for none) and collaborationMode (the one
 * Codex reported as it opened the conversation); windowFrom(window) (where the window Codex reports comes from, as a
 * usage event's contextWindowFrom, or null: page-info.js); commandProcesses() (the processes Codex runs for it,
 * [{ pid, argv }] or a Promise of them, which name the process of each command it left running); noFolder (the sentence a conversation
 * started with no folder refuses each message with, '' for one that sends: no-folder.js); standby (true for one made
 * for a page that waits for its first message, which has no thread, sends nothing and keeps what is picked on it here:
 * standsBy); held (the picks Codex had not taken when the conversation was last closed, as heldNow gave them: heldAgain)
 * and holdSettings(settings) (called with what is held each time it changes, {} once Codex has taken everything:
 * held-settings.js); picks and picksRead (Codex's requirements and permission profiles for its folder, where they were read
 * before it was made: permission-picks.js readPicks); memories ({ useMemories,
 * generateMemories }, the memory switches its thread runs with) and keepMemories(m) (the switches picked before its
 * first message, for the next new conversation); codexHome() (the CODEX_HOME of its app-server, under which a
 * message's text documents are written: documents.js); outputSchedule(fn, ms) (in place of setTimeout for the waits of
 * live-output.js, for checks).
 */
function createConversation(opts) {
  const { now = Date.now, log = () => {} } = opts;
  let server = opts.server;
  /* Codex writes a conversation to disk with its first turn; until then no other app-server can resume it. */
  let persisted = !!opts.existing;
  const thread = opts.thread || {};
  const id = String(thread.id);
  const listeners = new Set();
  const pending = new Map();
  const items = new Map();
  /* The last call of a server's tool that is still running, or null (an MCP tool's call is kept in `items` from its
     item/started to its item/completed). */
  const runningMcpCallOf = (server, tool) => {
    let found = null;
    for (const it of items.values()) {
      if (it && it.type === 'mcpToolCall' && String(it.server || '') === String(server || '') && String(it.tool || '') === String(tool || '')) found = it;
    }
    return found;
  };
  /* Approvals given by hand, for the suggestion of Approve for me, which Codex's panel words without "This may use
     more credits." for a ChatGPT sign-in on the openai provider (opts.signInKind() names the sign-in of the
     conversation's channel). */
  const nudge = createNudge({ withoutCredits: () => typeof opts.signInKind === 'function' && opts.signInKind() === 'chatgpt'
    && String((thread && thread.modelProvider) || '') === 'openai' });
  /* Whether the suggestion of Approve for me stands. */
  let nudgeOpen = false;
  /* The standing suggestion's row, or null. */
  let nudgeRow = null;
  const withdrawNudge = () => {
    const row = nudgeRow;
    nudgeRow = null;
    if (row) emit({ type: 'other', ...row, withdrawn: true, at: now() });
  };
  /* The conversation goes on in another app-server (relaunchNow, live, a change of channel), as Codex's panel
     withdraws its suggestion when its connection to Codex changes. */
  const serverChanged = () => { if (nudge.dismiss()) { nudgeOpen = false; withdrawNudge(); } };
  /* Whether the last turn can be resumed with an empty turn (resumableOf), until another starts. */
  let resumable = false;
  /* The turn/completed Codex sent last, read before the mapper turns it into a turnEnd: { id, resumable }. */
  let completed = null;
  /* The conversation's memory switches as Codex's /memories dialog has them: whether it brings memories in (fixed when
     its thread starts) and whether memories are made from it (thread/memoryMode/set). */
  const memoryState = { useMemories: true, generateMemories: true, ...(opts.memories && typeof opts.memories === 'object' ? opts.memories : {}) };
  let model = modelIdOf(opts.model || thread.model || '');
  let effort = String(opts.effort || thread.reasoningEffort || '');
  /* The approval settings Codex last reported for the conversation (as it started or was opened, or as its settings
     changed), or null; and its mode (modeOf), null while Codex has reported none. */
  let policy = opts.policy && typeof opts.policy === 'object' && opts.policy.approvalPolicy ? { ...opts.policy } : null;
  let mode = modeOf(policy);
  /* The mode's settings for each turn/start, where the app-server cannot keep them in the conversation's settings. */
  let turnSettings = null;
  /* Codex's permission profiles, requirements and config.toml for the conversation's folder (permission-picks.js), read
     once it opens and again after the model or the folder changes; null where Codex lists no profiles. picksSettled
     says whether the first reading has ended. */
  let picks = opts.picksRead === true && opts.picks && typeof opts.picks === 'object' ? opts.picks : null;
  let picksSettled = opts.picksRead === true;
  let settlePicks = () => {};
  const picksRead = picksSettled ? Promise.resolve() : new Promise((resolve) => { settlePicks = resolve; });
  const menuNow = () => (picks ? permissionPicks.menuOf({ ...picks, model }) : null);
  /*
   * Read only while Codex's Windows sandbox is not set up or must be updated, as windows-sandbox.js reports with
   * _sandboxReadOnly (sandboxWants): Codex's composer then runs a conversation on this computer in its Read only mode
   * and labels the mode button Ask for approval, as for Codex's other asking modes; each turn carries Read only's
   * settings, so that its messages are sent. None of this applies where the requirements leave Read only out or make
   * the model run with automatic review: the conversation then keeps its mode, and windows-sandbox.js keeps its
   * messages back. Codex keeps a turn's settings for the turns after it, so once a conversation has run in Read only
   * this way it stays in Read only (sandboxLeft), and once the sandbox is set up the mode picked last on this
   * machine stands in for that (keptOver), as in Codex's composer.
   */
  let sandboxWants = false;
  let sandboxLeft = false;
  /* Not before the permission choices have been read: whether the requirements allow Read only is not known then, and
     what starts a turn waits for them (windows-sandbox.js gate). */
  const sandboxReadOnly = (menu = menuNow()) => sandboxWants && picksSettled && (!menu || (menu.readOnlyAllowed !== false && !menu.required));
  const readOnlyNow = () => codexModeOf(policy) === 'read-only';
  /* The approval mode picks on their way to Codex (setMode): `picks` numbers them, `waiting` counts those Codex has yet
     to answer, `latest` is the last pick while some are waiting ('' otherwise), and `answered` the number of the
     latest pick whose answer Codex applied. */
  const modeAsks = { picks: 0, waiting: 0, latest: '', answered: 0 };
  /*
   * The mode picked last on this machine (opts.keptMode(), index.js), where Codex's composer has it in place of the
   * conversation's own: on settings of one of Codex's built-in profiles or of none, in a mode other than the
   * conversation's that the menu lets it be in, with no automatic review required; not Full access over a workspace
   * sandbox given without a profile; and not where both are among ASKING_MODES, which Codex's composer leaves as the
   * conversation has it. A conversation that the sandbox left in Read only takes the mode picked last whatever its own
   * mode is, and the next turn then carries that mode's settings (turnStart). '' otherwise.
   */
  function keptOver(menu) {
    const kept = typeof opts.keptMode === 'function' ? String(opts.keptMode() || '') : '';
    if (!MODE_SETTINGS[kept] || (menu && (menu.required || !menu.modes.includes(kept)))) return '';
    if (sandboxLeft && readOnlyNow()) return kept;
    if (!menu || !mode || kept === mode) return '';
    if (ASKING_MODES.has(kept) && ASKING_MODES.has(mode)) return '';
    const prof = policy && typeof policy.profile === 'string' ? policy.profile : '';
    if (prof && !prof.startsWith(':')) return '';
    if (!prof && kept === 'full-access' && policy && policy.sandbox && policy.sandbox.type === 'workspaceWrite') return '';
    return kept;
  }
  /* A mode's settings as this conversation's menu has Codex run them: Ask for approval read only where the profile a
     conversation runs with by default is the read-only one. */
  const settingsOf = (m, menu) => (m === 'ask' && menu && menu.readOnly ? { ...MODE_SETTINGS.ask, permissions: ':read-only' } : MODE_SETTINGS[m]);
  /* The mode's value in the menu, as Codex's composer shows it: a profile of config.toml's own by its id; the mode
     picked last on this machine where it stands in (keptOver); and Custom for a mode of Ask for approval's where the
     requirements leave Ask for approval out. */
  function modeNow() {
    const menu = menuNow();
    if (sandboxReadOnly(menu)) return menu && !menu.defaultOk ? 'custom' : 'ask';
    const prof = policy && typeof policy.profile === 'string' ? policy.profile : '';
    if (prof && !prof.startsWith(':')) return `profile:${prof}`;
    /* A mode that Codex has not answered yet is shown from the moment it is picked, as in Codex's composer (setMode). */
    const m = modeAsks.latest || keptOver(menu) || mode || '';
    return m === 'ask' && menu && !menu.defaultOk ? 'custom' : m;
  }
  /* The mode Codex's composer shows for the conversation, by Codex's mode names (codexModeOf): Read only while the
     Windows sandbox has it run so, Approve for me where the requirements make its model run with automatic review,
     the mode picked last on this machine where that stands in (keptOver), and the conversation's own settings
     otherwise. */
  function codexModeNow(menu = menuNow()) {
    if (sandboxReadOnly(menu)) return 'read-only';
    if (menu && menu.required) return 'guardian-approvals';
    const kept = keptOver(menu);
    return codexModeOf(kept ? policyOfSettings(settingsOf(kept, menu)) : policy);
  }
  /* Whether an approval given by hand now counts toward the suggestion of Approve for me, as Codex's panel judges it at
     the answer: the conversation in Codex's default mode (`auto`), not its Read only or granular mode; its permission
     choices read, Codex's panel counting nothing while its settings are still loading; and Approve for me a mode the
     menu lets it be in. Where Codex lists no permission profiles (picks null) the menu offers every mode. A change of
     mode clears no count: the approvals given in another mode are simply not counted. */
  function nudgeCounts() {
    if (!picksSettled) return false;
    const menu = menuNow();
    return codexModeNow(menu) === 'auto' && (!menu || menu.modes.includes('auto-review'));
  }
  /* The collaboration mode, 'plan' or 'default', and whether the next turn is the first after plan mode. */
  let collab = opts.collaborationMode && opts.collaborationMode.mode === 'plan' ? 'plan' : 'default';
  let leftPlan = false;
  const presets = () => (typeof opts.collaborationModes === 'function' ? opts.collaborationModes() || [] : []);
  /* The collaboration mode `m` as Codex takes it: the preset's kind with the model and effort picked here, and
     developer_instructions null, for the mode's own. */
  const collabOf = (m) => ({ mode: m, settings: { model: model || String(thread.model || ''), reasoning_effort: effort || null, developer_instructions: null } });
  let channel = String(opts.channel || '');
  /* Set by the engine (index.js) once the app-server the conversation is loaded in takes no new turn, as its channel
     would now start Codex otherwise or is gone: the conversation goes to the app-server its channel starts now as soon
     as nothing of its own runs on the old one (relaunchNow). */
  let relaunching = false;
  const readFile = opts.readFile || readSmall;
  let title = String(thread.name || wordsOf(requestOf(review.previewTitle(thread.preview))).trim() || '').split('\n')[0];
  /* Whether a turn runs ('working', or 'waiting' on a request of it) or none ('idle'); `status` is the same but for
     questions Codex left in a reply (asksOpen). `asksAsked` holds questions of the turn under way that no message of
     the user's has answered: they wait from that turn's end. */
  let turnStatus = 'idle';
  let asksOpen = false;
  let asksAsked = false;
  let waitingTool = '';
  let waitingKind = '';
  let lastUserAt = 0;
  /* When it last said something or called a tool. A turn whose reply after its last tool call is a dash or [[quiet]]
     (chat/src/host/quiet-turn.js) leaves nothing to read: while the running turn is one, lastReplyAt is what it was
     before that turn began (replyBefore), so such a turn does not move it. A reply whose pieces so far spell the
     start of [[quiet]] is held the same way (heldAt, when its latest piece came), so that a session list read between
     its pieces does not mark the conversation unread for a moment; if the turn ends on such a start, the reply was
     words after all, and lastReplyAt takes heldAt. */
  let lastReplyAt = 0;
  let replyBefore = 0;
  let heldAt = 0;
  const quietTurn = createQuietTurn();
  let turnId = '';
  let waiters = [];
  let queued = [];
  /* How many messages send() was given: each one waiting here (queued) and each one this conversation put into Codex's
     queue (mine) keeps its number (seq), the order they were sent in. */
  let sentSeq = 0;
  /* Turns that ended, so that a turn/start answer arriving after its own turn/completed does not mark it running, and
     an item that comes after its turn's turnEnd is not taken for the start of another turn. */
  const ended = new Set();
  const endTurnId = (tid) => {
    ended.add(tid);
    while (ended.size > ENDED_KEPT) ended.delete(ended.values().next().value);
  };
  /* The commands of the running turn that have started and not ended, and the commands Codex still runs after their
     turn ended, each by item id as { id, title, processId, cwd, startedMs, pid }. */
  const commands = new Map();
  const left = new Map();
  const gone = new Set();
  /* The running turn's unified exec commands as the last runningInTurn event counted them. */
  let inTurnSaid = 0;
  function noteInTurn() {
    const count = [...commands.values()].filter((c) => c.unified).length;
    if (count === inTurnSaid) return;
    inTurnSaid = count;
    emit({ type: 'runningInTurn', count, at: now() });
  }
  const noteGone = (key) => {
    gone.delete(key);
    gone.add(key);
    while (gone.size > GONE_KEPT) gone.delete(gone.values().next().value);
  };
  /* Whether this app-server lists background terminals; false once it has answered that it has no such method. */
  let terminals = true;
  /* The commands thread/backgroundTerminals/clean stopped, until their item/completed: Codex answers the clean, and a
     list read after it no longer has them, before that item comes, which is still the late end of their call. */
  const cleaned = new Set();
  const noteCleaned = (key) => {
    cleaned.add(key);
    while (cleaned.size > GONE_KEPT) cleaned.delete(cleaned.values().next().value);
  };
  /* Set when the user stops a turn whose turn/start Codex has not answered yet: it is stopped once Codex names it. */
  let stopOnStart = false;
  /* Set while a turn from sendNotice() is starting: its turnStart is the next one. */
  let noticeText = null;
  /* The turn/start requests on their way, before their answer says which turn they began. */
  let starting = 0;
  /* Turns that began, counted, so that a request can tell whether one began while it waited for its answer. */
  let turnsBegun = 0;
  let historyRead = false;
  let replay = null;
  /* A replay of the conversation, which says whether questions in a reply still wait for the user. */
  /* A turn stopped at the usage limit says so in the words Codex's page gives this account (usage-limit.js). */
  const wordLimit = (ev) => (ev && ev.type === 'turnEnd' && ev.error && ev.error.kind === 'usageLimit' && typeof opts.usageLimitText === 'function'
    ? { ...ev, error: { ...ev.error, message: String(opts.usageLimitText() || ev.error.message) } } : ev);
  /* The replay of `t`'s turns; `older` for turns before the newest, which say nothing of what waits now. */
  const replayOf = (t, older = false) => {
    const r = markAsks(markNotices(historyEvents(t).map(wordLimit).map((ev) => turnFigures.filled(id, ev))));
    if (!older && !turnId && !starting) { asksOpen = r.open; asksAsked = r.asked; }
    /* A turn read back that failed in a way Codex's panel resumes says so as it did when it ended, and the last one
       says whether the conversation can be resumed. */
    const turns = t && Array.isArray(t.turns) ? t.turns : [];
    const can = new Set(turns.filter((x) => x && x.status === 'failed' && resumableOf(x)).map((x) => String(x.id)));
    const last = turns.length ? turns[turns.length - 1] : null;
    if (!older && !turnId && !starting) resumable = !!last && resumableOf(last);
    const events = can.size ? r.events.map((ev) => (ev.type === 'turnEnd' && ev.error && can.has(String(ev.turnId)) ? { ...ev, error: { ...ev.error, resumable: true } } : ev)) : r.events;
    return events;
  };
  /* For a conversation read from its end: the cursor of each place of an earlierHistory event given, the turns given
     since it was last read (none is given twice), its metadata (thread/read without turns) and, for a fork, where it
     goes on from its source with its first own turn of all. */
  const earlierCursors = new Map();
  const turnsGiven = new Set();
  let pageHead = null;
  let pageFork = null;
  let forkPart = null;
  /* A page's answer (history-read.js) as thread/read gives the thread's metadata: without its turns or `earlier`. */
  const metaOf = (r) => {
    const out = { ...(r || {}), thread: { ...((r && r.thread) || {}) } };
    delete out.earlier;
    delete out.thread.turns;
    return out;
  };
  if (thread.turns && thread.turns.length) replay = replayOf(thread);
  /* The turns this conversation asked Codex for, so that one Codex starts on its own is told apart: `asking` counts
     requests (turn/start, thread/compact/start) whose turn has not yet started, `asked` holds the ids turn/start
     answered with before their turn/started came, and `begun` the turns that started before their answer. */
  let asking = 0;
  const asked = new Set();
  const begun = new Set();
  /* The turn a later host tells again, and whether the earlier host found it asked for (takeOver()). */
  let forcedAsk = null;
  function solicited(tid) {
    if (forcedAsk && forcedAsk.turnId === tid) { const v = forcedAsk.asked; forcedAsk = null; return v; }
    const r = askedFor(tid);
    if (runTurn && runTurn.turnId === tid && runTurn.asked === undefined) runTurn.asked = r;
    return r;
  }
  function askedFor(tid) {
    if (asked.delete(tid)) return true;
    if (asking > 0) { asking--; begun.add(tid); return true; }
    /* Codex starts a queued message's turn by itself. */
    return mine.size > 0 || listed.length > 0;
  }
  /* A request's answer: '' when it failed, so no turn of its own will start. */
  function answered(tid) {
    if (tid && begun.delete(tid)) return;
    asking = Math.max(0, asking - 1);
    if (tid) asked.add(tid);
  }
  let disposed = false;
  /* Whether the engine was closed (its dispose()), which stops every app-server it started. */
  const engineClosed = () => typeof opts.engineClosed === 'function' && opts.engineClosed() === true;
  /* The checkpoint of the app-server the conversation is loaded in (checkpoint.js, index.js): written now, soon, or
     once an answer has gone out. */
  const save = () => { if (!disposed && typeof opts.save === 'function') opts.save(); };
  const saveSoon = () => { if (!disposed && typeof opts.saveSoon === 'function') opts.saveSoon(); };
  const saveAfter = () => { if (!disposed && typeof opts.saveAfter === 'function') opts.saveAfter(); };
  /* Whether a line of the app-server's output is being taken now. */
  const inLine = () => !!(server && server.rpc && server.rpc.inLine);
  /* Set while an answer to a request of the app-server's is on its way to it: given (resolve()) and written through
     promise callbacks (rpc.js answer), all of which have run before setImmediate fires. */
  let answering = 0;
  const answerGoes = () => { answering += 1; setImmediate(() => { answering -= 1; }); };
  /* Where in the app-server's output, in bytes, the line being read starts, or the end of the last line read when no
     line is being read. */
  const lineAt = () => { const r = server && server.rpc; if (!r) return 0; return r.inLine ? Number(r.lineStart) || 0 : Number(r.offset) || 0; };
  /* For the checkpoint: the turn that runs, from its turn/started, as { turnId, from (the byte its line starts at),
     asked (whether this conversation asked for it), notice (the text of the engine notice it was started for) }, and
     the conversation's state as it began (snapshot()); null between turns. */
  let runTurn = null;
  let base = null;
  /* The turn turn/start's answer named before its turn/started came: until that is read, the checkpoint keeps it as the
     turn that runs (durable()). */
  let answeredTurn = '';
  /* That turn while it still is the one that runs; '' for none. */
  const answeredNow = () => (!runTurn && answeredTurn && answeredTurn === turnId && !ended.has(answeredTurn) ? answeredTurn : '');
  /* The requests the app-server asked of this conversation (onServerRequest), by their JSON-RPC id: { rpcId, method,
     at, askedAt, from, params (while it is open and was asked before the turn that runs), settled (the event that
     settled it, once it has), declined, quiet (answered under the engine's rules, without asking) }. Kept while open,
     and those of the turn that runs until it ends. */
  const asks = new Map();
  /* The requests this conversation sent that start or join a turn (turn/start, turn/steer, thread/queue/add,
     thread/compact/start), by their id: { id, method, clientId, answeredAt (the byte of the line of their answer,
     null before it came) }. Kept until answered, and those answered during the running turn until that turn ends. */
  const reqs = new Map();
  /* The messages sent here that are not written to the app-server yet, by clientUserMessageId: { text, extra }. */
  const unwritten = new Map();
  /* Taken on from an earlier conversation host (takeOver()): the lines of the app-server's output before `skipBefore`
     were that host's, and while `replaying` the ones after it, up to where it read, are read again, which writes
     nothing to Codex that it did not write then. Both apply to the app-server taken over, until the conversation moves
     to another. */
  let skipBefore = 0;
  let replaying = false;
  /* Set once letGo() has handed the conversation to the next conversation host. */
  let letGone = false;
  /* Codex's queue of follow-up messages (thread/queue/*); false once the app-server has answered that it has none.
     `mine` holds the messages this conversation queued there, by clientUserMessageId, until their turn starts, with
     the send() they resolve and their seq (none for those a conversation host before this one queued); `listed` is
     the queue as Codex last listed it, and `inputs` each listed message's input by its queue id. `echoed` holds the
     clientUserMessageIds of the messages whose userMessage was given already. */
  let codexQueue = true;
  /* Whether Codex's queue waits because the user stopped the turn before it, and since when (paused-queues.js keeps the
     time): 0 while it does not, or when that time is not known. */
  let queuePaused = false;
  let pausedAt = 0;
  const mine = new Map();
  let listed = [];
  const inputs = new Map();
  const echoed = new Set();
  const noteEchoed = (c) => {
    echoed.delete(c);
    echoed.add(c);
    while (echoed.size > ECHOED_KEPT) echoed.delete(echoed.values().next().value);
  };
  /* The clientUserMessageIds of the messages whose record the page has: given by a userMessageRecorded, or with the
     message's own userMessage. */
  const recorded = new Set();
  const noteRecorded = (c) => {
    recorded.delete(c);
    recorded.add(c);
    while (recorded.size > ECHOED_KEPT) recorded.delete(recorded.values().next().value);
  };
  /* The record Codex keeps message `c` under, from the userMessage item it reports for it, once. */
  function giveRecord(c, item) {
    const messageId = String((item && item.id) || '');
    if (!messageId || recorded.has(c)) return;
    noteRecorded(c);
    emit({ type: 'userMessageRecorded', clientId: c, messageId });
  }
  /* The clientUserMessageIds of the messages whose turn Codex has started: a message leaves the queue as its turn
     starts, and a list of the queue Codex answers after that, read before it, does not put it back. The list Codex's
     change asks for comes a round trip later, and on a slow machine after the turn is over. */
  const dequeued = new Set();
  function leftQueue(c) {
    dequeued.delete(c);
    dequeued.add(c);
    while (dequeued.size > ECHOED_KEPT) dequeued.delete(dequeued.values().next().value);
    const gone = listed.filter((q) => q.clientId === c);
    if (!gone.length) return;
    listed = listed.filter((q) => q.clientId !== c);
    for (const q of gone) inputs.delete(q.id);
    emitQueue();
  }
  /* The sub-agents this conversation started, by thread id, with their titles: their requests come to this
     conversation, since no tab has them open. */
  const children = new Map();
  const childRunning = new Map();
  /* The commands this conversation's sub-agents run, which another part of the engine follows
     (src/engines/codex/subagent-work.js): { list(), owns(id), stop(id), stopAll(), check() }, or null. The methods
     backgroundWork, stopBackground, stopAllBackground and checkBackground take them in; abort() does not. */
  let family = null;
  /* Whether the app-server keeps a pick of model and effort in the conversation's own settings: false once it has
     answered that it has no thread/settings/update (noSettingsUpdate), and for a conversation made for a page that
     waits for its first message (opts.standby), which has no thread: its picks stay here. */
  let settingsKept = opts.standby !== true && !(server && typeof server === 'object' && noSettingsUpdate.has(server));
  /* Called on that answer: the picks go with the next turn/start, and neither this conversation nor one opened in that
     app-server later asks it again. */
  function noSettingsUpdates() {
    settingsKept = false;
    if (server && typeof server === 'object') noSettingsUpdate.add(server);
  }
  /*
   * Sends thread/settings/update with `params`. On an app-server that has not answered one yet, a request made while
   * the first, of this conversation or another opened in it, is on its way goes only after its answer, and not at all
   * where that answer is that the method is missing: picked in quick succession, a model and an effort ask an older
   * Codex once. Resolves with true once Codex took them, and false where the app-server has no thread/settings/update
   * or the conversation closed meanwhile; any other error rejects. `answered(error)`, when given, is called as Codex's
   * answer is read, `error` null where Codex took them: before the lines read in the same chunk after it, so that a
   * thread/settings/updated among them (another client's change right after) finds the pick taken.
   */
  async function askSettings(params, answered = null) {
    let s = await live();
    for (;;) {
      if (!settingsKept || disposed) return false;
      if (keyable(s) && noSettingsUpdate.has(s)) { noSettingsUpdates(); return false; }
      const first = keyable(s) && !settingsUpdateAnswered.has(s) ? settingsUpdateAsked.get(s) : null;
      if (!first) break;
      await first;
      s = await live();
    }
    const req = (async () => s.request('thread/settings/update', { threadId: id, ...params }, answered ? { onAnswer: (at, e) => answered(e) } : undefined))();
    if (keyable(s) && !settingsUpdateAnswered.has(s)) {
      const first = req.then(() => { settingsUpdateAnswered.add(s); }, (e) => { if (unknownMethod(e)) noSettingsUpdate.add(s); })
        .finally(() => { if (settingsUpdateAsked.get(s) === first) settingsUpdateAsked.delete(s); });
      settingsUpdateAsked.set(s, first);
    }
    try {
      await req;
    } catch (e) {
      if (unknownMethod(e)) { noSettingsUpdates(); return false; }
      throw e;
    }
    return true;
  }
  /*
   * The picks made here that Codex has not taken yet, by field: model, effort, serviceTier, collaborationMode ('plan'
   * or 'default') and mode ({ mode, settings }: a mode of MODES and the settings sent for it), each { value, n }, n
   * being the number of the pick that set it. A thread/settings/update Codex answered takes its fields up to its pick's
   * number, and a turn/start Codex answered takes the fields it carried that were picked before it was sent, Codex
   * keeping a turn's settings for the turns after it, each as its answer is read. Until then what Codex reports
   * (thread/settings/updated) does not undo them, and opts.holdSettings keeps them past this object (held-settings.js).
   */
  const held = new Map();
  let picksMade = 0;
  const heldNow = () => Object.fromEntries([...held].map(([k, h]) => [k, h.value]));
  const tellHeld = () => {
    if (typeof opts.holdSettings !== 'function') return;
    try { opts.holdSettings(heldNow()); } catch (e) { log(`codex settings held for ${id}: ${e.message}`); }
  };
  function hold(fields) {
    const n = ++picksMade;
    for (const [k, v] of Object.entries(fields)) held.set(k, { value: v, n });
    tellHeld();
    return n;
  }
  /* Codex took fields `keys` as they were up to pick `n`; with `only`, of that pick alone (one that did not happen). */
  function taken(keys, n, only = false) {
    let gone = false;
    for (const k of keys) {
      const h = held.get(k);
      if (h && (only ? h.n === n : h.n <= n)) { held.delete(k); gone = true; }
    }
    if (gone) tellHeld();
  }
  /*
   * Gives Codex settings picked here for its next turns, at once, as Codex's panel does (its
   * updateThreadSettingsForNextTurn), whether or not a turn runs: `fields` the pick as hold() keeps it, and `params`
   * the thread/settings/update fields for it, sent as askSettings sends them. Resolves with true once Codex took them,
   * and false where the app-server has no thread/settings/update, in which case the pick goes with the next turn/start
   * (or the conversation closed before it was sent, the pick staying held). Any other error rejects; the
   * pick stays held with `keepOnError` (the model and effort, which each turn/start carries anyway), and is dropped
   * otherwise. Codex's answer takes the pick, or drops it, as its line is read, and `onTaken` runs then where Codex took
   * it: what Codex reports after it in the same chunk then counts.
   */
  async function updateSettings(fields, params = fields, { keepOnError = false, onTaken = null } = {}) {
    const n = hold(fields);
    if (!settingsKept || disposed) return false;
    const keys = Object.keys(fields);
    const answered = (e) => {
      if (!e) { taken(keys, n); if (onTaken) onTaken(); } else if (!keepOnError && !unknownMethod(e)) taken(keys, n, true);
    };
    try {
      if (!(await askSettings(params, answered))) return false;
    } catch (e) {
      if (!keepOnError) taken(keys, n, true);
      throw e;
    }
    return true;
  }
  let windowSent = Number(opts.windowSent) > 0 ? Number(opts.windowSent) : 0;
  /* The model the conversation ran with before the user changed it, until the next turn says so (modelChangeRow). */
  let modelBefore = null;
  /* The user changed the model from `was`: kept as Codex's panel keeps it, the first change's starting point, and
     forgotten when the model goes back to it. Only a conversation with a turn has one. */
  const notePick = (was) => {
    if (!persisted || !was || was === model) return;
    if (modelBefore === null) modelBefore = was;
    else if (model === modelBefore) modelBefore = null;
  };
  /* The model's name as Codex's panel says it: model/list's display name, else Custom. */
  const nameOf = (m) => {
    const e = (typeof opts.models === 'function' ? opts.models() : []).find((x) => x && (x.id === m || x.model === m));
    const n = e && String(e.displayName || '').trim();
    return n ? modelLabel(n) : 'Custom';
  };
  /* Before the user message of a turn: the row saying the model changed since the last turn, as Codex's panel puts it
     above that message, unless the new model is an upgrade of the old. */
  function modelChangeRow() {
    const from = modelBefore;
    modelBefore = null;
    if (!from || !model || from === model || isUpgrade(from, model)) return;
    emit({ type: 'other', kind: 'modelChanged', id: `modelChanged:${randomUUID()}`, title: `Model changed from ${nameOf(from)} to ${nameOf(model)}.`,
      text: 'Switching models mid-chat may affect response quality and compact context', detail: { fromModel: from, toModel: model }, status: 'done', at: now() });
  }

  /*
   * The picks Codex had not taken when the conversation was last closed (opts.held, as heldNow gave them), applied as
   * it opens again: they override what Codex reported as it opened the conversation, so that its page shows them and
   * its next turn/start carries them. A model picked this way gets its "Model changed" row above the next message, as
   * it would have without the close. They go to Codex's settings at once if its app-server has thread/settings/update.
   */
  function heldAgain(h) {
    if (!h || typeof h !== 'object') return;
    const fields = {};
    if (typeof h.model === 'string' && h.model) { const was = model; model = modelIdOf(h.model); notePick(was); fields.model = model; }
    if (typeof h.effort === 'string' && h.effort) { effort = h.effort; fields.effort = effort; }
    if (typeof h.serviceTier === 'string' || h.serviceTier === null) fields.serviceTier = h.serviceTier;
    if (h.collaborationMode === 'plan' || h.collaborationMode === 'default') {
      leftPlan = collab === 'plan' && h.collaborationMode === 'default';
      collab = h.collaborationMode;
      fields.collaborationMode = collab;
    }
    const m = h.mode && typeof h.mode === 'object' ? h.mode : null;
    if (m && MODE_SETTINGS[m.mode] && m.settings && typeof m.settings === 'object') {
      mode = m.mode;
      policy = policyOfMode(m.mode);
      turnSettings = { ...m.settings };
      fields.mode = { mode: m.mode, settings: { ...m.settings } };
    }
    if (!Object.keys(fields).length) return;
    const n = hold(fields);
    const params = { ...(fields.model ? { model: fields.model } : {}), ...(fields.effort ? { effort: fields.effort } : {}),
      ...('serviceTier' in fields ? { serviceTier: fields.serviceTier } : {}), ...(fields.collaborationMode ? { collaborationMode: collabOf(fields.collaborationMode) } : {}),
      ...(fields.mode ? fields.mode.settings : {}) };
    /* As Codex's answer is read (askSettings). */
    const answered = (e) => {
      if (e) return;
      if (fields.mode && held.has('mode') && held.get('mode').n === n) turnSettings = null;
      taken(Object.keys(fields), n);
    };
    Promise.resolve().then(async () => {
      if (!settingsKept || disposed || replaying) return;
      try {
        await askSettings(params, answered);
      } catch (e) {
        log(`codex thread/settings/update of ${id}, opened again: ${e.message}`);
      }
    });
  }
  heldAgain(opts.held);

  /* The slash commands offered now: /init only while no turn runs or is starting, as Codex's panel offers it. */
  const commandList = () => [...COMMANDS, ...(review.inRepository(thread.cwd) ? [REVIEW_COMMAND] : []),
    ...(!turnId && !starting && review.initOffered(thread.cwd, opts.home) ? [INIT_COMMAND] : [])].map((c) => ({ ...c }));
  let commandsSaid = null;
  /* A `commands` event when the list differs from the one last given, so that the page's slash menu follows it. */
  function noteCommands() {
    if (disposed) return;
    const list = commandList();
    const key = JSON.stringify(list.map((c) => c.name));
    if (commandsSaid === null) commandsSaid = JSON.stringify([...COMMANDS, ...(review.inRepository(thread.cwd) ? [REVIEW_COMMAND] : []),
      ...(review.initOffered(thread.cwd, opts.home) ? [INIT_COMMAND] : [])].map((c) => c.name));
    if (key === commandsSaid) return;
    commandsSaid = key;
    emit({ type: 'commands', commands: list });
  }
  /* The slash commands with the folder looked at again, for the page's / menu as it opens: Codex's panel offers /review
     as soon as git init makes the folder a repository, not after the answer kept about it runs out. The list is the one
     last given from now on, so that a turn's end says the list again only when it differs from this one. */
  function refreshCommands() {
    review.forgetRepository(thread.cwd);
    const list = commandList();
    if (!disposed) commandsSaid = JSON.stringify(list.map((c) => c.name));
    return list;
  }

  /* The commands whose request the user answered with Deny, by their call's id (respondPermission): their result says
     so (`outcome` 'declined'), for the page to mark the call Declined as the Claude Code panel marks a call it denied. */
  const userDeclined = new Set();
  const emit = (ev) => {
    if (ev && ev.type === 'toolResult' && userDeclined.has(String(ev.id))) {
      userDeclined.delete(String(ev.id));
      ev = { ...ev, outcome: 'declined' };
    }
    quietTurn.event(ev);
    if (ev.type === 'turnStart') { replyBefore = lastReplyAt; heldAt = 0; }
    if (ev.type === 'text' || ev.type === 'toolCall') {
      const held = quietTurn.mayBeQuiet();
      lastReplyAt = held ? replyBefore : now();
      heldAt = held && !quietTurn.quiet() ? now() : 0;
    }
    if (ev.type === 'turnEnd' && heldAt) { lastReplyAt = heldAt; heldAt = 0; }
    /* A conversation Codex has not named is titled with its first message's first line, which is the preview Codex
       gives it when it is opened again; of a message another conversation or a supervisor sent, the first line of its
       words, as a Claude Code conversation is titled (mapper.js wordsOf). */
    if (ev.type === 'userMessage' && !ev.synthetic && !title && typeof ev.text === 'string') title = wordsOf(ev.text).trim().split('\n')[0].trim();
    if (ev.type === 'subagent' && ev.childId) children.set(String(ev.childId), String(ev.title || children.get(String(ev.childId)) || ''));
    if (ev.type === 'subagent' && ev.childId && ev.status) {
      if (ev.status === 'running') childRunning.set(String(ev.childId), children.get(String(ev.childId)) || '');
      else childRunning.delete(String(ev.childId));
    }
    for (const fn of [...listeners]) { try { fn(ev); } catch (e) { log(`codex listener failed: ${(e && e.stack) || e}`); } }
    if (relaunching && RELAUNCH_AFTER.has(ev.type)) relaunchNow();
    if (SAVE_SOON_AFTER.has(ev.type)) saveSoon();
    /* An event that comes from no line of the app-server's output, given while no turn runs, is followed at once by the
       checkpoint, whose mark of the conversation host's journal is then past it (index.js checkpointOf): a later host
       that cuts its journal at that mark has what follows told again from the output, and this event is in none of it.
       While an answer to a request of the app-server's is on its way, the checkpoint is written once it has gone out
       (saveAfter): written before, it would no longer have the request. What a command prints is told again from the
       output. */
    if (ev.type !== 'toolOutput' && !inLine() && !runTurn && !answeredNow()) { if (answering > 0) saveAfter(); else save(); }
  };
  /* What the commands running print, passed on as toolOutput events, merged (live-output.js); opts.outputSchedule in
     place of setTimeout for its waits. */
  const liveOutput = createLiveOutput({ emit, now, schedule: opts.outputSchedule });
  /* The model and effort picked here, kept in the conversation's own settings, which Codex records with it: a pick
     made before the next message is not lost when the window reloads, and Codex's own panel shows it too. Each
     turn/start carries them as well. */
  function keepForNew() {
    if (typeof opts.keepModel !== 'function' || disposed || opts.noFolder || !model || effort === 'persistent') return;
    Promise.resolve().then(() => opts.keepModel({ model, effort })).catch((e) => log(`codex model ${model} for new conversations: ${e.message}`));
  }
  function keepSettings(fields) {
    const some = Object.fromEntries(Object.entries(fields).filter(([, v]) => v));
    if (disposed || !Object.keys(some).length) return;
    updateSettings(some, some, { keepOnError: true }).catch((e) => log(`codex thread/settings/update of ${id}: ${e.message}`));
  }
  const backgroundEvent = (c, st) => ({ type: 'background', id: c.id, kind: 'shell', title: c.title, status: st, at: st === 'running' ? c.startedMs : now(),
    ...(c.pid ? { pid: c.pid } : {}) });
  /* Compactions asked for here (compact()) that Codex has not begun yet: the next ones the mapper sees are the user's. */
  let compactionsAsked = 0;
  const compactionAsked = () => { if (compactionsAsked <= 0) return false; compactionsAsked--; return true; };
  const mapper = createLiveMapper((ev) => {
    if (ev.type === 'turnStart') {
      turnsBegun++;
      /* Codex writes the thread down with its first turn, which may start before turn/start answers, or without one. */
      persisted = true;
      turnId = ev.turnId; turnStatus = 'working';
      resumable = false;
      Promise.resolve().then(noteCommands);
      if (noticeText !== null) {
        const text = noticeText;
        noticeText = null;
        emit({ type: 'userMessage', text, at: ev.at, synthetic: true });
        emit({ ...ev, unsolicited: true });
        return;
      }
    }
    if (ev.type === 'title') title = ev.title;
    if (ev.type === 'other' && ev.kind === 'agentMessage' && ev.detail && Array.isArray(ev.detail.questions) && ev.detail.questions.length) asksAsked = true;
    if (ev.type === 'usage' && ev.contextWindow && typeof opts.windowFrom === 'function') {
      const from = opts.windowFrom(ev.contextWindow);
      if (from) ev = { ...ev, contextWindowFrom: from };
    }
    if (ev.type === 'turnStart' && queuePaused) { queuePaused = false; pausedAt = 0; if (opts.pausedQueues) opts.pausedQueues.drop(id); Promise.resolve().then(() => emitQueue()); }
    if (ev.type === 'turnEnd') {
      ev = wordLimit(ev);
      turnFigures.keep(id, ev);
      if (ev.turnId) endTurnId(ev.turnId);
      if (asksAsked) { asksOpen = true; asksAsked = false; }
      if (asksOpen) ev = { ...ev, waitingFor: 'question' };
      resumable = !!completed && completed.id === String(ev.turnId || '') && completed.resumable;
      completed = null;
      if (resumable && ev.error) ev = { ...ev, error: { ...ev.error, resumable: true } };
      if (ev.reason === 'aborted' && (listed.length || mine.size)) { queuePaused = true; pausedAt = (opts.pausedQueues && opts.pausedQueues.add(id)) || now(); Promise.resolve().then(() => emitQueue()); }
      turnId = '';
      turnStatus = 'idle';
      /* A sub-agent's request is of the sub-agent's own thread and turn, which go on: it waits on, as on Codex's page,
         unless the app-server has exited. */
      settleAll('cancel', server.exited ? null : (p) => !!p.from);
      /* Codex keeps running a command of its unified exec whose item is still open after the turn, and what it prints
         goes on to its row, unless the app-server has exited, which stops every such command. Any other command still
         open is not counted as one. */
      const still = [...commands.values()];
      commands.clear();
      noteInTurn();
      const runOn = server.exited ? [] : still.filter((c) => c.runsOn);
      for (const c of runOn) { left.set(c.id, c); emit(backgroundEvent(c, 'running')); }
      for (const c of still) if (!runOn.includes(c)) liveOutput.end(c.id);
      emit(ev);
      noteCommands();
      const done = waiters;
      waiters = [];
      for (const w of done) w(ev);
      startQueued();
      if (still.length && !server.exited) checkBackground();
      return;
    }
    emit(ev);
  }, { now, modelId: () => (model ? `codex/${model}` : ''), effort: () => effort, solicited, cwd: () => String(thread.cwd || ''), compactionAsked,
    /* A message of the user's answers the questions, but the text of a notice is not one. */
    userMessage: (text) => { if (!String(text || '').startsWith(NOTICE_HEAD)) { asksOpen = false; asksAsked = false; } },
    /* Every message this conversation sends carries a clientUserMessageId, and one Codex reports with a clientId is
       given by queuedStarted when this conversation did not give it already; the mapper gives the others. */
    shownMessage: (item) => !!(item && item.clientId) });

  /* The commands Codex still runs, as listed now; the end of one it no longer lists. Without the list, what the items
     said stands. A conversation whose first turn has not started runs no command, and Codex is not asked: Codex's panel
     never lists background terminals, and lists none for a new tab. */
  async function checkBackground() {
    if (disposed) return;
    if (server.exited) { settleLeft(); return; }
    if (!terminals || !persisted) return;
    const listed = new Map();
    try {
      let cursor = null;
      for (let i = 0; i < TERMINAL_PAGES; i++) {
        const r = await server.request('thread/backgroundTerminals/list', { threadId: id, ...(cursor ? { cursor } : {}) });
        for (const t of (r && Array.isArray(r.data) ? r.data : [])) if (t && t.itemId) listed.set(String(t.itemId), t);
        cursor = r && r.nextCursor;
        if (!cursor) break;
      }
    } catch (e) {
      if (unknownMethod(e)) terminals = false;
      else if (!notLoaded(e)) log(`codex thread/backgroundTerminals/list of ${id}: ${e.message}`);
      return;
    }
    if (disposed) return;
    for (const [itemId, c] of [...left]) {
      if (listed.has(itemId)) continue;
      left.delete(itemId);
      liveOutput.end(itemId);
      emit(backgroundEvent(c, 'done'));
    }
    /* The processes Codex runs for this conversation, read once for the commands it names no process for. */
    let procs = null;
    const taken = new Set([...left.values()].map((c) => c.pid).filter(Boolean));
    for (const [itemId, t] of listed) {
      if (commands.has(itemId) || gone.has(itemId)) continue;
      const known = left.get(itemId);
      const title = String(t.command || (known && known.title) || '');
      let pid = posMs(t.osPid) || (known ? known.pid : 0);
      if (!pid && typeof opts.commandProcesses === 'function') {
        if (!procs) {
          try { procs = (await opts.commandProcesses()) || []; } catch (e) { procs = []; log(`codex processes of ${id}: ${e.message}`); }
          /* The processes are read in a child process (background.js commandProcessesAway): the conversation may have
             closed meanwhile. */
          if (disposed) return;
        }
        pid = pidOfCommand(title, procs, taken);
      }
      if (pid) taken.add(pid);
      const c = { id: itemId, title, processId: String(t.processId || (known && known.processId) || ''),
        cwd: String(t.cwd || (known && known.cwd) || ''), startedMs: known ? known.startedMs : now(), pid };
      if (known && known.title === c.title && known.pid === c.pid && known.processId === c.processId) continue;
      left.set(itemId, c);
      emit(backgroundEvent(c, 'running'));
    }
  }

  /* Every command left running is over, as after its app-server exited. */
  function settleLeft() {
    for (const c of [...left.values()]) { left.delete(c.id); liveOutput.end(c.id); emit(backgroundEvent(c, 'done')); }
  }

  async function stopBackground(itemId) {
    const c = left.get(String(itemId || ''));
    if (!c) return { ok: false, said: 'It has already ended.' };
    if (!c.processId) return { ok: false, said: 'Codex named no process for this command, so it cannot be stopped from here.' };
    try {
      const r = await (await live()).request('thread/backgroundTerminals/terminate', { threadId: id, processId: c.processId });
      if (r && r.terminated) return { ok: true, said: '' };
    } catch (e) {
      return { ok: false, said: unknownMethod(e) ? 'This Codex cannot stop a command it left running.' : `Codex could not stop it: ${e.message}` };
    }
    await checkBackground();
    return { ok: false, said: 'It had already ended.' };
  }

  /* Stops every command the conversation left running, as Codex's panel's "Stop all background terminals" does:
     thread/backgroundTerminals/clean, which stops all of them, and then the list is read again (checkBackground). Each
     stopped command ends with its call's result, failed, as its item/completed comes. Promise of { ok, said }, as
     stopBackground's. */
  async function stopAllBackground() {
    if (server.exited) { settleLeft(); return { ok: true, said: '' }; }
    for (const key of left.keys()) noteCleaned(key);
    try {
      await server.request('thread/backgroundTerminals/clean', { threadId: id });
    } catch (e) {
      for (const key of left.keys()) cleaned.delete(key);
      return { ok: false, said: unknownMethod(e) ? 'This Codex cannot stop the commands it left running.' : `Codex could not stop them: ${e.message}` };
    }
    await checkBackground();
    return { ok: true, said: '' };
  }

  /* An item of a turn that has ended: a command left running ends with its call's result and the end of its
     background work; a sub-agent the turn left running says it finished, as Codex reports it in that turn; any other
     item gives at most its call's result. Either way no new call is drawn. */
  function lateItem(method, p) {
    const item = p.item || {};
    const key = String(item.id || '');
    if (method !== 'item/completed') return;
    /* Its result gives all it printed. */
    liveOutput.end(key);
    const at = posMs(p.completedAtMs) || now();
    /* A sub-agent's report a late wait call brings comes as it does in the turn (mapper.js createReports). */
    for (const ev of subagentEventsOf(item)) { mapper.reports.note(ev); emit({ ...ev, at }); }
    const r = toolResultOf(item);
    if (r) emit({ type: 'toolResult', id: r.id, content: r.content, isError: r.isError, at, ...(r.display ? { display: r.display } : {}) });
    for (const ev of mapper.reports.of(item, at)) emit(ev);
    noteGone(key);
    const c = left.get(key);
    if (c) { left.delete(key); emit(backgroundEvent(c, 'done')); }
  }

  function noteCommand(method, p) {
    const item = p.item || {};
    const key = String(item.id || '');
    if (method === 'item/completed') { commands.delete(key); liveOutput.end(key); noteGone(key); noteInTurn(); return; }
    /* `runsOn`: whether it may outlive its turn. */
    commands.set(key, { id: key, title: scriptOf(item.command), processId: String(item.processId || ''), cwd: String(item.cwd || ''),
      startedMs: posMs(p.startedAtMs) || posMs(item.startedAtMs) || now(), pid: 0, unified: item.source === 'unifiedExecStartup',
      runsOn: item.source === 'unifiedExecStartup' || item.source === undefined || item.source === null });
    noteInTurn();
  }

  /* A question Codex answers by itself when nobody does (blocking false) leaves the conversation working. */
  function refreshWaiting() {
    const open = [...pending.values()].filter((p) => p.blocking !== false);
    const last = open[open.length - 1];
    waitingKind = last ? last.waitKind || last.kind : '';
    waitingTool = last ? last.tool : '';
    if (turnId) turnStatus = last ? 'waiting' : 'working';
  }

  /* Answers every request still waiting: with `action` 'cancel' as a turn ends or the conversation closes; with 'stop'
     as the user stops the conversation, each as Codex's panel answers it then: an approval declined, a request for
     permissions granted nothing, a request for input with no answers, an MCP server's request declined. Those `keep`
     accepts wait on. Returns how many it answered. */
  function settleAll(action, keep = null) {
    const stop = action === 'stop';
    let count = 0;
    for (const [requestId, p] of [...pending]) {
      if (keep && keep(p)) continue;
      count++;
      pending.delete(requestId);
      if (p.timer) clearTimeout(p.timer);
      const a = !stop ? action : p.kind === 'permission' ? 'deny' : 'decline';
      answerGoes();
      p.resolve(p.answerFor(a));
      const settled = p.kind === 'permission' ? { type: 'permissionSettled', requestId, decision: 'deny' } : { type: 'questionSettled', requestId, action: a, at: now() };
      noteSettled(requestId, settled);
      emit(settled);
    }
    refreshWaiting();
    if (count) saveAfter();
    return count;
  }

  /* A message's words, with the files and selections that go with it listed before them as Codex's own panel lists
     them (mapper.js filesHead): by name, path and lines, for Codex to read itself, and its long pastes after them by
     the start of their words (pasted.js). A selection's own text does not go, as it does not from Codex's panel, and no
     mention item goes for a file: Codex gives the model nothing for one. send() gives the documents it wrote
     (writeDocuments) as files after those of `extra`. */
  function inputOf(text, extra = {}) {
    const input = [];
    const words = String(text == null ? '' : text);
    const images = Array.isArray(extra) ? extra : (extra.images || []);
    const all = (Array.isArray(extra) ? [] : (extra.files || [])).filter((f) => f && typeof f.path === 'string' && f.path);
    const files = all.filter((f) => !pasted.isPaste(f.path));
    const pastes = all.filter((f) => pasted.isPaste(f.path)).map((f) => ({ path: f.path, label: pasted.labelOf(f.path) }));
    const head = files.length || pastes.length ? filesHead(files, pastes, words) : '';
    input.push({ type: 'text', text: head ? `${head}${words}\n` : words, text_elements: [] });
    /* A skill or a plugin picked in the message box, as Codex's page sends them: { kind: 'skill', name, path } of a
       skill (settings.js skillList) and { kind: 'plugin', name, path: 'plugin://<id>' } of a plugin (pluginList). */
    for (const m of Array.isArray(extra) ? [] : (extra.mentions || [])) {
      if (!m || typeof m.name !== 'string' || !m.name || typeof m.path !== 'string' || !m.path) continue;
      input.push({ type: m.kind === 'skill' ? 'skill' : 'mention', name: m.name, path: m.path });
    }
    for (const img of images) {
      if (img && img.data && img.mediaType) input.push({ type: 'image', url: `data:${img.mediaType};base64,${img.data}` });
    }
    return input;
  }

  /*
   * The context a message carries for the model, as Codex's additionalContext: a map of a source's key to { kind:
   * 'application' | 'untrusted', value, name? }, which replaces the set Codex holds when the message is delivered; {}
   * clears it, and without one Codex keeps the set it has. Codex gives the model an entry when it is new or its value
   * has changed: an application entry as a developer message in a tag named by its key, an untrusted one as the
   * output of a tool of its name. send's extra gives it as
   *   ideContext          the IDE's state as text (the open file, its selection, the open tabs), which goes as the
   *                       untrusted entry ide_context, as Codex's panel sends it
   *   additionalContext   entries of the map as they are
   * and each message carries, as Codex's panel's does whatever the settings, the application entry
   * codex_apps_client_time_context with the reader's time zone and date (opts.clientZone(): the zone, or null when the
   * engine gives none).
   */
  function contextOf(extra) {
    const x = extra && !Array.isArray(extra) ? extra : {};
    const given = x.additionalContext && typeof x.additionalContext === 'object' && !Array.isArray(x.additionalContext) ? x.additionalContext : null;
    const ide = typeof x.ideContext === 'string' && x.ideContext.trim() ? x.ideContext : '';
    let zone = null;
    try { zone = typeof opts.clientZone === 'function' ? opts.clientZone() : null; } catch (_) { zone = null; }
    const time = zone ? { [TIME_CONTEXT_KEY]: { kind: 'application', value: clientTimeText(zone, new Date(now())) } } : null;
    if (!given && !ide) return time ? { additionalContext: time } : {};
    const out = {};
    for (const [key, e] of Object.entries(given || {})) {
      if (!key || !e || typeof e !== 'object' || typeof e.value !== 'string') continue;
      out[key] = { kind: e.kind === 'untrusted' ? 'untrusted' : 'application', value: e.value, ...(typeof e.name === 'string' && e.name ? { name: e.name } : {}) };
    }
    if (ide) out.ide_context = { kind: 'untrusted', name: 'ide_context', value: ide };
    return { additionalContext: { ...out, ...(time || {}) } };
  }

  /* Picks out the documents of `extra` that go as files. A 'pdf' among them is not sent: attachments() takes none. */
  const keptDocumentsOf = (extra) => (extra && !Array.isArray(extra) && Array.isArray(extra.documents) ? extra.documents.filter((d) => d && documents.KINDS.includes(d.kind)) : []);
  /* How many messages are having their documents written now. */
  let writing = 0;
  /* Writes each document of `list` to a file for Codex to read; resolves [{ path, name }]. */
  async function writeDocuments(list) {
    if (!list.length) return [];
    let home = '';
    try { home = typeof opts.codexHome === 'function' ? String(opts.codexHome() || '') : ''; } catch (_) { home = ''; }
    const written = await documents.write(list, documents.folderOf(home, thread.cwd, id));
    return written.map((d) => ({ path: d.path, name: d.shown }));
  }

  /* The attachments of a message as a replay gives them (mapper.js userInputOf), with the names the page gave its
     images, which Codex does not keep: inputOf sends the images of `extra`, in their order. A document comes as a
     replay gives it too, by the name the message gives its file (documents.js). */
  function attachmentsOf(input, extra) {
    const images = (Array.isArray(extra) ? extra : (extra && extra.images) || []).filter((img) => img && img.data && img.mediaType);
    let k = 0;
    return userInputOf(input).attachments.map((a) => {
      if (a.kind !== 'image') return a;
      const img = images[k++];
      return img && typeof img.name === 'string' && img.name ? { ...a, name: img.name } : a;
    });
  }

  function waitTurnEnd() {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    waiters.push(resolve);
    return { promise, resolve };
  }

  /* The move to another channel under way (setOption), or null: a request made meanwhile, a message's turn among them,
     goes to the app-server the conversation is on once it ends, rather than to one that has let it go. */
  let moving = null;
  /* Whether something of the conversation's own runs on its app-server, which leaving it would cut off: a turn, a
     request that starts one on its way there (opts.startsOnWay), or messages in Codex's queue, which Codex starts there
     itself as the turn before them ends. */
  const runsHere = () => !!turnId || turnStatus !== 'idle' || (typeof opts.startsOnWay === 'function' && opts.startsOnWay(server) > 0)
    || ((mine.size > 0 || listed.length > 0) && !queuePaused) || worksHere();
  /* Whether the conversation still has work running in its app-server after its turn, which leaving or stopping that
     app-server would end: commands it left running in Codex's background terminals (`left`), a request waiting for the
     user, and its sub-agents' turns (childRunning). */
  const worksHere = () => left.size > 0 || pending.size > 0 || childRunning.size > 0;
  /* Leaves an app-server that takes no new turn (relaunching) for the one the conversation's channel starts now
     (opts.relaunch), unless something of its own runs on it (runsHere): requests made meanwhile wait for the move
     (moving), and one that fails is tried again by the next request. The move, or null when it does not start. */
  function relaunchNow() {
    if (!relaunching || moving || disposed || typeof opts.relaunch !== 'function') return null;
    if (runsHere()) { lookAgainSoon(); return null; }
    relaunching = false;
    const from = server;
    const move = Promise.resolve().then(() => opts.relaunch({ persisted }));
    moving = move;
    let moved = false;
    move.then((s) => { moved = true; if (s && s !== from) { server = s; skipBefore = 0; settleLeft(); serverChanged(); } },
      (e) => { if (!disposed) relaunching = true; log(`codex conversation ${id} could not go on in the app-server its channel starts now: ${(e && e.message) || e}`); })
      /* The channels changed again while it moved: it moves on at once, and after a move that failed with the next
         request only. */
      .finally(() => { if (moving === move) moving = null; if (moved && relaunching) relaunchNow(); });
    return move;
  }
  /* While the conversation waits to leave its app-server, its background terminals are read again every
     RELAUNCH_LOOK_MS (checkBackground()), as no event says that one has ended. */
  let lookTimer = null;
  function lookAgainSoon() {
    if (lookTimer || disposed || !worksHere()) return;
    lookTimer = setTimeout(() => {
      lookTimer = null;
      if (!relaunching || disposed) return;
      checkBackground().catch(() => {}).then(() => relaunchNow());
    }, Number(opts.relaunchLookMs) > 0 ? Number(opts.relaunchLookMs) : RELAUNCH_LOOK_MS);
    if (lookTimer.unref) lookTimer.unref();
  }
  async function live() {
    while (moving) await moving.catch(() => {});
    if (relaunching) { const m = relaunchNow(); if (m) await m; }
    if (!server.exited) return server;
    if (typeof opts.reattach !== 'function') throw new Error('Codex stopped (codex app-server exited)');
    server = await opts.reattach();
    skipBefore = 0;
    settleLeft();
    childRunning.clear();
    serverChanged();
    return server;
  }

  /* Whether Codex's record of the conversation, as app-server `s` reads it, holds the message sent with
     clientUserMessageId `c` in one of its latest turns (thread/turns/list, else thread/read with the turns on an
     app-server that has no such list); null when the record cannot be read. */
  async function recordHolds(s, c) {
    const holds = (turns) => (Array.isArray(turns) ? turns : []).some((t) => t && Array.isArray(t.items)
      && t.items.some((i) => i && i.type === 'userMessage' && String(i.clientId || '') === c));
    try {
      const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'summary', sortDirection: 'desc', limit: RECORD_TURNS });
      return holds(r && r.data);
    } catch (e) {
      if (!unknownMethod(e)) { log(`codex thread/turns/list of ${id}: ${e.message}`); return null; }
    }
    try {
      const r = await s.request('thread/read', { threadId: id, includeTurns: true });
      const turns = r && r.thread && Array.isArray(r.thread.turns) ? r.thread.turns : [];
      return holds(turns.slice(-RECORD_TURNS));
    } catch (e) {
      log(`codex thread/read of ${id}: ${e.message}`);
      return null;
    }
  }

  /*
   * Request `method` for the message of clientUserMessageId `c` failed as `e` on app-server `s`, with `began` the turns
   * begun before it was made. When `s` exited before it answered (rpc.js CLOSED), as Codex does with a request that
   * comes after it was told to stop, the message may never have reached it: { to } is then the app-server started
   * after it, which the conversation is resumed on, for the message to go to once. That is so only when nothing says
   * the old one took it: no turn began meanwhile, Codex reported no item of it, and the record the new app-server reads
   * holds no message of `c`. A message Codex reported, or that the record holds, is not sent again, so that the model
   * does not get it twice: { error } says Codex has it (`kept`). Nor is one when the conversation cannot be resumed or
   * its record read: { error } says that whether Codex has it is not known (`unsure`). Otherwise {}, and `e` stands.
   */
  async function afterExit(e, s, c, began, method) {
    if (disposed || !c || !e || e.code !== CLOSED || !s || !s.exited || turnsBegun !== began) return {};
    /* { error } of a message that is not sent again: Codex has it (`kept`), or whether it has it is not known
       (`unsure`), which its turnEnd says (keptOf) for whoever handed it on (src/delivery-receipt.js). */
    const kept = (words) => ({ error: Object.assign(new Error(`${words}, but its app-server exited before it answered (${e.message}); it is not sent again`), { code: e.code, kept: true }) });
    const unsure = () => ({ error: Object.assign(new Error(`Codex's app-server exited before it answered (${e.message}), and whether it recorded the message is not known; it is not sent again`), { code: e.code, unsure: true }) });
    if (recorded.has(c)) {
      log(`codex app-server exited before it answered ${method} for ${id}, after it reported the message: it is not sent again`);
      return kept('Codex reported the message');
    }
    let to;
    try { to = await live(); } catch (x) {
      log(`codex app-server exited before it answered ${method} for ${id}, and the conversation could not be resumed: ${(x && x.message) || x}`);
      return unsure();
    }
    if (to === s) return {};
    if (disposed) return unsure();
    const holds = await recordHolds(to, c);
    if (holds === false) {
      log(`codex app-server exited before it answered ${method} for ${id}; the message is not in its record and goes to the app-server started after it`);
      return { to };
    }
    if (holds === true) {
      log(`codex app-server exited before it answered ${method} for ${id}, after it recorded the message: it is not sent again`);
      return kept('Codex recorded the message');
    }
    log(`codex app-server exited before it answered ${method} for ${id}; whether it recorded the message is not known, so it is not sent again`);
    return unsure();
  }

  /* The input and context of the turn this conversation last started, by its id: what Retry of a held reply sends again
     (retrySafetyBuffered). */
  let lastStart = null;
  /* `more` holds the fields of this message alone (contextOf); `clientId` is the clientUserMessageId it goes with. */
  async function startTurn(input, more = {}, clientId = '', { outsidePlan = false } = {}) {
    /* In plan mode the mode carries the model and effort, which then go nowhere else. A review runs outside it. */
    const plan = outsidePlan ? null : collab === 'plan' ? { collaborationMode: collabOf('plan') } : leftPlan ? { collaborationMode: collabOf('default') } : null;
    if (!outsidePlan) leftPlan = false;
    /* The mode picked last on this machine, where it stands in for the conversation's own (keptOver), goes with the
       turn, as Codex's composer sends it; the conversation is in it from then on. */
    const menu = menuNow();
    /* Read only's settings while the Windows sandbox is not set up (sandboxReadOnly), in place of any mode's. */
    const readOnly = sandboxReadOnly(menu);
    const kept = readOnly ? '' : keptOver(menu);
    /* A speed pick Codex has not taken yet is sent with the turn; Codex keeps a turn's settings for the turns after
       it. */
    const speed = held.has('serviceTier') ? { serviceTier: held.get('serviceTier').value } : {};
    const params = { threadId: id, input, ...(model && !(plan && collab === 'plan') ? { model } : {}), ...(effort && !(plan && collab === 'plan') ? { effort } : {}),
      ...speed, ...(turnSettings || {}), ...(readOnly ? SANDBOX_READ_ONLY : kept ? settingsOf(kept, menu) : {}), ...(plan || {}), ...more, ...(clientId ? { clientUserMessageId: clientId } : {}) };
    /* Once Codex answers, it has taken the picks made before this point that the turn carries. */
    const sentPick = picksMade;
    const carried = ['model', 'effort', ...(params.serviceTier !== undefined ? ['serviceTier'] : []), ...(plan ? ['collaborationMode'] : []),
      ...(params.approvalPolicy ? ['mode'] : [])];
    const end = waitTurnEnd();
    starting++;
    asking++;
    try {
      /* A working folder that is gone gives way to the window's, which the turn carries and Codex keeps for the turns
         after it; a worktree of Codex's own that is gone refuses the turn (opts.turnCwd, missing-cwd.js). */
      const where = typeof opts.turnCwd === 'function' ? String((await opts.turnCwd(String(thread.cwd || ''))) || '') : '';
      if (where) { thread.cwd = where; params.cwd = where; }
      const s = await live();
      /* Let go of while the message was on its way: what let it go has run its course by the next turn of the event
         loop, the engine's closing among it as the conversation host stops (opts.engineClosed), as for a message
         steered into a running turn (send). */
      if (disposed && !engineClosed()) await new Promise((r) => setImmediate(r));
      /* The engine closed while the message was on its way: it is stopping this app-server, and the message does not
         go to it. */
      if (engineClosed()) throw new Error(ENGINE_CLOSED);
      const began = turnsBegun;
      let r;
      /* Codex took the picks the turn carries as its answer is read, so that what it reports after it in the same chunk
         counts. */
      const onAnswer = (t) => (at, e) => { t.onAnswer(at); if (!e) taken(carried, sentPick); };
      const first = tracked('turn/start', clientId);
      try {
        r = await s.request('turn/start', params, { timeoutMs: 120000, onId: first.onId, onAnswer: onAnswer(first) });
        first.done();
      } catch (e) {
        first.done();
        /* A turn the user stopped meanwhile is not started again. */
        const next = stopOnStart ? {} : await afterExit(e, s, clientId, began, 'turn/start');
        if (!next.to) {
          /* Sent before the engine closed, and unanswered as the engine stopped the app-server: Codex had the message,
             and nothing says whether it kept it. As for a turn that began there, send() gets no end here. */
          if (!next.error && e && e.code === CLOSED && s.exited && disposed && engineClosed()) {
            starting--;
            stopOnStart = false;
            answered('');
            log(`codex app-server stopped with the engine before it answered turn/start for ${id}: whether it kept the message is not known`);
            return end.promise;
          }
          throw next.error || e;
        }
        const again = tracked('turn/start', clientId);
        try { r = await next.to.request('turn/start', params, { timeoutMs: 120000, onId: again.onId, onAnswer: onAnswer(again) }); } finally { again.done(); }
      }
      starting--;
      persisted = true;
      if (readOnly) { policy = policyOfSettings(SANDBOX_READ_ONLY); mode = modeOf(policy); sandboxLeft = true; }
      else if (kept && keptOver(menuNow()) === kept) { policy = policyOfMode(kept); mode = kept; sandboxLeft = false; if (kept !== 'ask') nudgeOpen = false; }
      const started = r && r.turn && r.turn.id ? String(r.turn.id) : '';
      if (started) answered(started);
      if (started) lastStart = { id: started, input, more };
      if (started && !turnId && !ended.has(started)) { turnId = started; turnStatus = 'working'; answeredTurn = started; }
      if (stopOnStart) { stopOnStart = false; if (started && !ended.has(started)) interruptTurn(started); }
    } catch (e) {
      starting--;
      stopOnStart = false;
      answered('');
      if (clientId) unwritten.delete(clientId);
      const ev = { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(e), ...keptOf(e) };
      waiters = waiters.filter((w) => w !== end.resolve);
      emit(ev);
      return ev;
    }
    return end.promise;
  }

  /* The next message waiting here starts a turn; one whose userMessage was not given yet gives it now. */
  function startQueued() {
    if (!queued.length || turnId) return;
    const next = queued.shift();
    if (next.shown) { noteEchoed(next.clientId); emit(next.shown); }
    startTurn(next.input, next.more, next.clientId).then(next.resolve);
  }

  /* The messages waiting here for the next turn, oldest first, as send() was given them: [{ messageId, text,
     attachments, extra?, ahead }], messageId being the clientUserMessageId each would go under. None is in Codex's
     queue; `ahead` is how many of the messages in it, as Codex last listed it, were sent before the one waiting: those
     this conversation queued before it, and those it did not queue, which were there before it opened. */
  function waiting() {
    const seqOf = (clientId) => { const m = mine.get(clientId); return m && m.seq > 0 ? m.seq : 0; };
    return queued.map((q) => {
      const u = unwritten.get(q.clientId) || {};
      const text = String(u.text == null ? '' : u.text);
      return { messageId: q.clientId, text, attachments: q.shown && Array.isArray(q.shown.attachments) ? q.shown.attachments : attachmentsOf(q.input, u.extra),
        ...(u.extra && typeof u.extra === 'object' && !Array.isArray(u.extra) ? { extra: u.extra } : {}),
        ahead: listed.filter((x) => !(seqOf(x.clientId) > q.seq)).length };
    });
  }
  /* Takes the message `messageId` (waiting()) back before its turn starts: its send() resolves with null. Promise of
     whether it was waiting here. */
  async function takeBackWaiting(messageId) {
    const i = queued.findIndex((q) => q.clientId === String(messageId || ''));
    if (i < 0) return false;
    const [q] = queued.splice(i, 1);
    unwritten.delete(q.clientId);
    q.resolve(null);
    return true;
  }

  /* What follows a message sent while a turn runs: extra.followUp for this message, else the setting. */
  function followUpOf(extra) {
    const x = extra && !Array.isArray(extra) ? extra.followUp : undefined;
    if (x === 'queue' || x === 'steer') return x;
    const set = typeof opts.followUp === 'function' ? opts.followUp() : '';
    return set === 'steer' || set === 'interrupt' ? 'steer' : 'queue';
  }

  /* extra.threadName of a conversation's first message: the name its caller gave it before it had a thread to keep
     one, as a page renamed before its first message, made one line; '' for none. */
  function firstNameOf(extra) {
    const x = extra && !Array.isArray(extra) ? extra.threadName : undefined;
    return typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '';
  }

  /* The queue as the queue event and queued() give it: each message's queue id, text and attachments, and whether this
     conversation queued it. */
  const queueItems = () => listed.map((q) => ({ id: q.id, text: q.text, ...(q.attachments.length ? { attachments: q.attachments.map((a) => ({ ...a })) } : {}),
    mine: mine.has(q.clientId) }));
  /* The queue event: the items, and `paused` while the queue waits after a stopped turn. */
  const queueEvent = () => ({ type: 'queue', items: queueItems(), ...(queuePaused && listed.length ? { paused: 'interrupted' } : {}) });
  let lastQueue = '';
  const emitQueue = () => {
    if (disposed) return;
    const ev = queueEvent();
    const key = JSON.stringify(ev);
    if (key === lastQueue) return;
    lastQueue = key;
    emit(ev);
  };
  /* Reads Codex's queue and gives it as a queue event when it changed; a read asked for while one runs runs again
     after it. */
  let listing = null;
  async function refreshQueue() {
    if (!codexQueue || disposed) return;
    if (listing) { listing.again = true; return listing.done; }
    let finish;
    listing = { again: false, done: new Promise((r) => { finish = r; }) };
    try {
      do {
        listing.again = false;
        const r = await (await live()).request('thread/queue/list', { threadId: id });
        const data = r && Array.isArray(r.data) ? r.data : [];
        inputs.clear();
        const next = data.filter((q) => q && q.id && !dequeued.has(String(q.clientUserMessageId || ''))).map((q) => {
          inputs.set(String(q.id), Array.isArray(q.input) ? q.input : []);
          const u = userInputOf(q.input);
          return { id: String(q.id), clientId: String(q.clientUserMessageId || ''), text: u.text, attachments: attachmentsOf(Array.isArray(q.input) ? q.input : []) };
        });
        listed = next;
        emitQueue();
      } while (listing.again && !disposed);
    } catch (e) {
      if (unknownMethod(e)) codexQueue = false;
      else log(`codex thread/queue/list of ${id}: ${e.message}`);
    } finally {
      const l = listing;
      listing = null;
      finish();
      if (l && l.again && !disposed) refreshQueue();
    }
    return undefined;
  }

  /* Puts the message `seq` (sentSeq) into Codex's queue: { done }, done resolving as send() does, or null when this
     app-server has no queue, or it would not take it. The entry is made before the request, since Codex may start the
     message's turn before it answers. */
  async function enqueue(input, clientId, seq) {
    let resolve;
    const done = new Promise((r) => { resolve = r; });
    mine.set(clientId, { resolve, seq });
    const t = tracked('thread/queue/add', clientId);
    try {
      await (await live()).request('thread/queue/add', { threadId: id, clientUserMessageId: clientId, input }, { onId: t.onId, onAnswer: t.onAnswer });
      t.done();
    } catch (e) {
      t.done();
      mine.delete(clientId);
      if (unknownMethod(e)) codexQueue = false;
      else log(`codex thread/queue/add to ${id}: ${e.message}`);
      return null;
    }
    refreshQueue();
    return { done };
  }

  /* A user message Codex reports with a clientUserMessageId this conversation has not given: one Codex started from
     its queue. Its userMessage is given now, and the send() that queued it resolves with its turn's end. One this
     conversation gave already gets its record. */
  function queuedStarted(item, at) {
    const c = String(item.clientId || '');
    if (!c) return;
    if (echoed.has(c)) { giveRecord(c, item); return; }
    noteEchoed(c);
    if (item.id) noteRecorded(c);
    const u = userInputOf(item.content);
    const attachments = attachmentsOf(Array.isArray(item.content) ? item.content : []);
    lastUserAt = at;
    modelChangeRow();
    emit({ type: 'userMessage', text: u.text, at, ...(attachments.length ? { attachments } : {}), messageId: String(item.id || '') });
    const entry = mine.get(c);
    if (entry) { mine.delete(c); waiters.push(entry.resolve); }
  }

  /* Takes the queued message `queueId` out of Codex's queue: Promise of { text, images, files } as send() would take it
     again, or null when it is no longer queued (its turn has started, say). The send() that queued it resolves with
     null. */
  async function unqueue(queueId) {
    const key = String(queueId || '');
    const q = listed.find((x) => x.id === key);
    const input = inputs.get(key) || [];
    const r = await (await live()).request('thread/queue/delete', { threadId: id, queuedSubmissionId: key });
    if (!r || !r.deleted) { await refreshQueue(); return null; }
    const entry = q && mine.get(q.clientId);
    if (entry) { mine.delete(q.clientId); entry.resolve(null); }
    await refreshQueue();
    return { text: userInputOf(input).text, ...extraOf(input) };
  }

  /* Changes the text of the queued message `queueId`, keeping what went with it: Promise of whether it was changed. */
  async function editQueued(queueId, text) {
    const key = String(queueId || '');
    const input = inputs.get(key);
    if (!input) return false;
    const next = editedInput(input, text);
    try {
      await (await live()).request('thread/queue/update', { threadId: id, queuedSubmissionId: key, input: next });
    } catch (e) {
      log(`codex thread/queue/update of ${id}: ${e.message}`);
      await refreshQueue();
      return false;
    }
    await refreshQueue();
    return true;
  }

  /* Sends the queued message `queueId` now, as Codex's panel's Steer does: into the running turn, and then out of the
     queue; with no turn running, Codex starts it as its turn (thread/queue/start), as after a turn that was stopped.
     Promise of whether it went. */
  async function steerQueued(queueId) {
    const key = String(queueId || '');
    const q = listed.find((x) => x.id === key);
    const input = inputs.get(key);
    if (!q || !input) return false;
    const s = await live();
    if (!turnId) {
      try { await s.request('thread/queue/start', { threadId: id, queuedSubmissionId: key }); } catch (e) {
        log(`codex thread/queue/start of ${id}: ${e.message}`);
        await refreshQueue();
        return false;
      }
      return true;
    }
    const entry = mine.get(q.clientId);
    const resolve = entry ? entry.resolve : () => {};
    const end = waitTurnEnd();
    const t = tracked('turn/steer', q.clientId);
    try {
      await s.request('turn/steer', { threadId: id, input, expectedTurnId: turnId, clientUserMessageId: q.clientId }, { onId: t.onId, onAnswer: t.onAnswer });
      t.done();
    } catch (e) {
      t.done();
      waiters = waiters.filter((w) => w !== end.resolve);
      log(`codex could not steer the queued message into turn ${turnId}: ${e.message}`);
      return false;
    }
    if (entry) mine.delete(q.clientId);
    end.promise.then(resolve);
    if (!echoed.has(q.clientId)) {
      noteEchoed(q.clientId);
      lastUserAt = now();
      emit({ type: 'userMessage', text: q.text, at: lastUserAt, ...(q.attachments.length ? { attachments: q.attachments } : {}), clientId: q.clientId });
    }
    try { await s.request('thread/queue/delete', { threadId: id, queuedSubmissionId: key }); } catch (e) { log(`codex thread/queue/delete of ${id}: ${e.message}`); }
    await refreshQueue();
    return true;
  }

  /* Puts Codex's queue in the order `ids`, the ids of its queued messages (queued()), as Codex's panel's Move up, Move
     down and dragging a message do: Promise of whether Codex took the new order. */
  async function reorderQueued(ids) {
    const order = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
    if (!order.length) return false;
    try { await (await live()).request('thread/queue/reorder', { threadId: id, queuedSubmissionIds: order }); } catch (e) {
      log(`codex thread/queue/reorder of ${id}: ${e.message}`);
      await refreshQueue();
      return false;
    }
    await refreshQueue();
    return true;
  }

  /* Starts Codex's queue again after a stopped turn, as Codex's panel's Resume does: Codex runs the next queued message
     as a turn and goes on with the rest. Promise of whether it started one. */
  async function resumeQueue() {
    if (turnId || !listed.length) return false;
    try { await (await live()).request('thread/queue/start', { threadId: id }); } catch (e) {
      log(`codex thread/queue/start of ${id}: ${e.message}`);
      await refreshQueue();
      return false;
    }
    return true;
  }

  /* As the conversation is opened again: where Codex still lists messages in its queue and no turn runs, the queue was
     cut with its turn, by the user's stop or by a window reload that stopped the app-server, after either of which Codex
     leaves it waiting. One the user stopped (opts.pausedQueues) is shown paused, as it was left; any other is started, as
     Codex's own page sends its queued follow-ups after a reload. Nothing is started where the user's stops cannot be
     known (no engine folder). Once. */
  let queueRestarted = false;
  async function restartQueue() {
    if (queueRestarted || disposed || !codexQueue || !opts.pausedQueues || !opts.pausedQueues.known) return;
    queueRestarted = true;
    if (!listed.length) { opts.pausedQueues.drop(id); return; }
    if (turnId || starting) return;
    if (opts.pausedQueues.has(id)) {
      if (!pausedAt && typeof opts.pausedQueues.at === 'function') pausedAt = opts.pausedQueues.at(id);
      if (!queuePaused) { queuePaused = true; emitQueue(); }
      return;
    }
    log(`codex conversation ${id}: opened again with ${listed.length} queued message(s), starting them`);
    await resumeQueue();
  }

  /* Empties Codex's queue, each message's send() resolving with null: Promise of how many were taken out. */
  async function clearQueue() {
    let n = 0;
    for (const q of listed.slice()) if (await unqueue(q.id)) n++;
    queuePaused = false;
    pausedAt = 0;
    if (opts.pausedQueues) opts.pausedQueues.drop(id);
    emitQueue();
    return n;
  }

  async function compact() {
    asking++;
    compactionsAsked++;
    const t = tracked('thread/compact/start');
    try { await (await live()).request('thread/compact/start', { threadId: id }, { onId: t.onId, onAnswer: t.onAnswer }); t.done(); } catch (e) {
      t.done();
      answered('');
      compactionsAsked = Math.max(0, compactionsAsked - 1);
      emit({ type: 'compaction', status: 'failed', error: e.message });
    }
    return null;
  }

  /* The conversation's name from its first message, as Codex's own page names a conversation its first message starts
     (first-title.js), asked for before that message's turn, without waiting for Codex's answer, so that the list never
     shows it under another title and the message does not wait on the name. `given`, a name the conversation was given
     before it had a thread to keep one (firstNameOf), is that name in place of the one the message's words give. */
  let firstNamed = false;
  async function nameFromFirst(input, extra, given = '') {
    firstNamed = true;
    const text = (input.find((c) => c && c.type === 'text') || {}).text || '';
    const excerpts = (Array.isArray(extra) ? [] : (extra && extra.files) || []).filter((f) => f && pasted.isPaste(f.path)).map((f) => pasted.excerptOf(f.path)).filter(Boolean);
    const words = firstTitle.wordsFor(text, excerpts);
    const name = given || firstTitle.titleOf(text, excerpts);
    if (!name) return;
    const request = async (method, params, o) => (await live()).request(method, params, o);
    if (!(await firstTitle.nameFirst(request, id, name, { log }))) return;
    /* Codex says it renamed the thread (thread/name/updated), which gives the page the title. */
    thread.name = name;
    title = name;
    /* Then, as Codex's page does, a shorter title from a model for a name made of the message's words; not for a name
       the conversation was given. */
    if (!given && typeof opts.askTitle === 'function') shorten(name, words).catch((e) => log(`the short title of ${id}: ${(e && e.message) || e}`));
  }

  /* Renames asked of the engine for this conversation (index.js renameSession): the user's, its own, a supervisor's. */
  let renamesAsked = 0;
  /* Names the conversation with the title a model gives for `words` (model-title.js) while its name is still `name`, the
     one its first message gave: not after a rename asked here, nor once Codex has another name for it, a rename made
     elsewhere. */
  async function shorten(name, words) {
    const asked = renamesAsked;
    const s = await live();
    const got = await opts.askTitle(s, { cwd: String(thread.cwd || ''), words, model });
    if (!got || got === name || renamesAsked !== asked || title !== name) return;
    const now = await s.request('thread/read', { threadId: id, includeTurns: false });
    if (!now || !now.thread || String(now.thread.name || '') !== name || renamesAsked !== asked || title !== name) return;
    await s.request('thread/name/set', { threadId: id, name: got });
    thread.name = got;
    title = got;
  }

  /* The send() calls under way, each { resolve, clientId }: a host that hands over ends those whose message reached the
     app-server (letGo()). */
  const sends = new Set();
  function send(text, extra = {}) {
    return new Promise((resolve) => {
      const tok = { resolve, clientId: '' };
      sends.add(tok);
      const done = (v) => { if (sends.delete(tok)) resolve(v); };
      let going;
      try { going = sendNow(text, extra, tok); } catch (e) { going = Promise.reject(e); }
      Promise.resolve(going).then(done, (e) => done({ type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(e) }));
    });
  }
  async function sendNow(text, extra = {}, tok = {}) {
    if (disposed) return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'unavailable', message: 'The conversation is closed' } };
    /* No folder: nothing reaches Codex, nor the page's log (no-folder.js); nor for a page that waits. */
    if (opts.noFolder) return folderRefusal(now());
    if (opts.standby) return standbyRefusal(now());
    /* As Codex's panel, the conversation is not compacted while a turn runs. */
    if (/^\/compact\s*$/.test(String(text || ''))) {
      if (turnId || starting) return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'badRequest', message: COMPACT_IN_TURN } };
      return compact();
    }
    const command = /^\/(review|init)(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
    if (command && command[1] === 'review' && review.inRepository(thread.cwd)) return runReview(command[2] || '');
    if (command && command[1] === 'init' && !command[2] && commandList().some((c) => c.name === 'init')) return runInit();
    /* The documents go as files in the conversation's own folder (documents.js), named in the message's list of files
       after the files it names; the message is not sent when one cannot be written. A message with none goes on at
       once; while a message's files are being written, no engine notice starts ahead of it (sendNotice). */
    /* The message counts as unwritten until its request is written (tracked()): a host that hands over meanwhile
       leaves it to whoever sends it again (unsent()). */
    const clientId = randomUUID();
    const seq = ++sentSeq;
    tok.clientId = clientId;
    unwritten.set(clientId, { text, extra });
    let docs = [];
    const kept = keptDocumentsOf(extra);
    if (kept.length) {
      writing++;
      try { docs = await writeDocuments(kept); } catch (e) {
        log(`codex could not write a document of a message to ${id}: ${e.message}`);
        unwritten.delete(clientId);
        return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'badRequest', message: `The attached file could not be kept for Codex to read: ${e.message}` } };
      } finally { writing--; }
    }
    const input = inputOf(text, docs.length ? { ...extra, files: [...(Array.isArray(extra.files) ? extra.files : []), ...docs] } : extra);
    const more = contextOf(extra);
    /* What started the turn, given by the caller (a TODO's CodeLens gives implement_todo): only on a turn it starts. */
    const trigger = extra && !Array.isArray(extra) && typeof extra.turnTrigger === 'string' && TRIGGER.test(extra.turnTrigger) ? { turnTrigger: extra.turnTrigger } : {};
    asksOpen = false;
    asksAsked = false;
    /* The user's message answers the suggestion of Approve for me, as far as holding automatic turns goes; a wake-up's
       or a scheduled task's, which goes while it stands (wakeup.js, chat/src/timer-line.js), does not. */
    if (!isTimerMessage(text)) nudgeOpen = false;
    lastUserAt = now();
    const attachments = attachmentsOf(input, extra);
    const shown = { type: 'userMessage', ...goalShown(text), at: lastUserAt, ...(attachments.length ? { attachments } : {}), clientId };
    const give = () => { noteEchoed(clientId); emit(shown); };
    /* A notice's turn is starting: the message goes after it rather than racing it for the thread. */
    if (noticeText !== null && !turnId) return new Promise((resolve) => queued.push({ input, more: { ...more, ...trigger }, resolve, clientId, shown, seq }));
    if (turnId && followUpOf(extra) === 'queue') {
      const inQueue = codexQueue ? await enqueue(input, clientId, seq) : null;
      if (inQueue) return inQueue.done;
      if (turnId) { unwritten.set(clientId, { text, extra }); return new Promise((resolve) => queued.push({ input, more: { ...more, ...trigger }, resolve, clientId, shown, seq })); }
    }
    if (!turnId) modelChangeRow();
    const naming = !turnId && !persisted && !firstNamed && !String(thread.name || '').trim();
    /* A name given before the first message is the conversation's title before the message shows, so that nothing
       names it by the message's words meanwhile. */
    const given = naming ? firstNameOf(extra) : '';
    if (given) { title = given; emit({ type: 'title', title: given }); }
    give();
    if (naming) nameFromFirst(input, extra, given).catch((e) => log(`naming conversation ${id}: ${e.message}`));
    if (turnId) {
      /* The app-server the message was steered on, and the turns begun before. */
      let steeredOn = null;
      let began = 0;
      try {
        const end = waitTurnEnd();
        try {
          steeredOn = await live();
          /* Let go of while the message was on its way: what let it go has run its course by the next turn of the
             event loop, the engine's closing among it as the conversation host stops (opts.engineClosed). */
          if (disposed && !engineClosed()) await new Promise((r) => setImmediate(r));
          /* The engine closed while the message was on its way: it is stopping this app-server, and the message does
             not go to it. */
          if (engineClosed()) throw new Error(ENGINE_CLOSED);
          began = turnsBegun;
          const t = tracked('turn/steer', clientId);
          try { await steeredOn.request('turn/steer', { threadId: id, input, expectedTurnId: turnId, clientUserMessageId: clientId, ...more }, { onId: t.onId, onAnswer: t.onAnswer }); } finally { t.done(); }
        } catch (e) {
          waiters = waiters.filter((w) => w !== end.resolve);
          throw e;
        }
        /* Codex took it into the running turn (steerSignal). */
        emit({ type: 'userMessageTaken', clientId });
        return end.promise;
      } catch (e) {
        log(`codex could not add the message to turn ${turnId}: ${e.message}`);
        /* An app-server that exited as the message came, with it, ended the turn: the message starts a turn on the next
           one only when nothing says the old one took it into the turn first (afterExit). */
        if (steeredOn && e && e.code === CLOSED && steeredOn.exited) {
          const next = await afterExit(e, steeredOn, clientId, began, 'turn/steer');
          if (!next.to) {
            /* Sent before the engine closed, and unanswered as the engine stopped the app-server: Codex had the message,
               and nothing says whether it took it into the turn. As for a turn/start, send() gets no end here. */
            if (!next.error && disposed && engineClosed()) {
              log(`codex app-server stopped with the engine before it answered turn/steer for ${id}: whether it took the message is not known`);
              return new Promise(() => {});
            }
            return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(next.error || e), ...keptOf(next.error) };
          }
        } else if (engineClosed()) {
          /* Nothing goes to an app-server the engine is stopping: not this message, nor its place in a queue. */
          return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(e) };
        }
        /* As Codex's panel does with a message Codex will not steer, it is queued. */
        const inQueue = turnId && codexQueue ? await enqueue(input, clientId, seq) : null;
        if (inQueue) return inQueue.done;
        if (turnId) { unwritten.set(clientId, { text, extra }); return new Promise((resolve) => queued.push({ input, more: { ...more, ...trigger }, resolve, clientId, seq })); }
      }
    }
    return startTurn(input, { ...more, ...trigger }, clientId);
  }

  /* A row of the engine's own in the timeline, saying what a command did. */
  const commandRow = (kind, title, extra = {}) => emit({ type: 'other', kind, id: `${kind}:${randomUUID()}`, title, status: 'done', at: now(), ...extra });

  /* /review [branch] (review-init.js): in this conversation, or with the reviewDelivery setting at 'detached' in a new
     one (opts.reviewElsewhere), whose id the row of kind 'review' gives for the page to open. Resolves as send() does;
     a detached review resolves with null once it has started. */
  async function runReview(arg) {
    const r = await review.reviewOf(thread.cwd, arg);
    if (r.error) {
      const ev = { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'badRequest', message: r.error } };
      emit(ev);
      return ev;
    }
    const delivery = typeof opts.reviewDelivery === 'function' && opts.reviewDelivery() === 'detached' ? 'detached' : 'inline';
    if ((delivery === 'detached' || turnId) && typeof opts.reviewElsewhere === 'function') {
      try {
        const started = await opts.reviewElsewhere(r.text);
        commandRow('review', 'Code review started in a new chat', { detail: { sessionId: started.id, cwd: started.cwd } });
      } catch (e) {
        commandRow('review', `Failed to start code review: ${e.message}`);
      }
      return null;
    }
    const input = [{ type: 'text', text: r.text, text_elements: [] }];
    const clientId = randomUUID();
    lastUserAt = now();
    modelChangeRow();
    noteEchoed(clientId);
    emit({ type: 'userMessage', text: r.ask, at: lastUserAt, review: true, clientId });
    return startTurn(input, { turnTrigger: 'code_review', collaborationMode: null }, clientId, { outsidePlan: true });
  }
  /* Starts a review whose message is `text` in this conversation, when it was made for one (index.js). */
  function startReview(text) {
    const input = [{ type: 'text', text, text_elements: [] }];
    const clientId = randomUUID();
    const shown = review.reviewShown(text) || { text };
    lastUserAt = now();
    noteEchoed(clientId);
    emit({ type: 'userMessage', text: shown.text, at: lastUserAt, ...(shown.review ? { review: true } : {}), clientId });
    return startTurn(input, { turnTrigger: 'code_review', collaborationMode: null }, clientId, { outsidePlan: true });
  }

  /* /init: Codex writes an AGENTS.md for the folder, as Codex's panel asks it to; with one there already, nothing is
     sent and a `toast` event says so, as that panel's passing note does, with no row in the timeline. */
  async function runInit() {
    if (review.hasAgentsFile(thread.cwd)) {
      emit({ type: 'toast', level: 'info', text: review.INIT_EXISTS, at: now() });
      return null;
    }
    return send(review.INIT_PROMPT);
  }

  /* Starts a turn with no input, as Codex's panel's startEmptyTurn does: `turnTrigger` resume_interrupted_task (its
     Resume of a turn that was stopped or failed) unless another is given (capacity_retry_manual, its Retry after a busy
     server), with the message's context. The app-server is started again first when it exited (live). Resolves as
     send() does, or with null while a turn runs or starts, or nothing can be sent. */
  async function resumeTurn(o = {}) {
    if (disposed || replaying || opts.noFolder || opts.standby || turnId || starting || pending.size || noticeText !== null) return null;
    const trigger = o && typeof o.turnTrigger === 'string' && o.turnTrigger ? o.turnTrigger : 'resume_interrupted_task';
    resumable = false;
    return startTurn([], { turnTrigger: trigger, ...contextOf({}) });
  }
  const resumeInterrupted = () => resumeTurn({ turnTrigger: 'resume_interrupted_task' });

  /*
   * Retry of turn `turnId`, whose reply Codex holds back for a safety check, with the faster model Codex named for it
   * (model/safetyBuffering/updated's fasterModel), as Codex's panel's Retry does (its retrySafetyBufferedTurn). The
   * effort is the conversation's when `model` supports it, else 'low', as model/list (hidden models too) says. While the
   * turn runs it is stopped (turn/interrupt, and the turns its sub-agents run, as that panel stops them then), taken
   * back while it is still the conversation's latest (thread/revert before it, thread/rollback of one turn where Codex
   * has no revert), and its message goes again as a turn of trigger safety_buffer_retry with that model and effort,
   * which the conversation keeps for the turns after it. Its rows stay on the page and its message is not given again.
   * With the turn no longer running, only the model and effort of the next turn change. Resolves as send() does (null
   * when only the settings changed); rejects, the page saying it could not retry, when any of that fails.
   */
  async function retrySafetyBuffered(o = {}) {
    const tid = String((o && o.turnId) || '');
    const want = modelIdOf(o && o.model);
    if (disposed) throw new Error('The conversation is closed');
    if (!tid || !want) throw new Error('Buffered turn not found.');
    const s = await live();
    const asked = effort || null;
    let list = null;
    try {
      list = await s.request('model/list', { cursor: null, includeHidden: true, limit: 100, ...(thread.modelProvider ? { modelProvider: String(thread.modelProvider) } : {}) });
    } catch (e) { log(`codex model/list for ${id}'s retry: ${e.message}`); }
    const entry = (list && Array.isArray(list.data) ? list.data : []).find((m) => m && m.model === want);
    const picked = entry && asked && (entry.supportedReasoningEfforts || []).some((e) => e && e.reasoningEffort === asked) ? asked : 'low';
    if (tid !== turnId) {
      await updateSettings({ model: want, effort: picked });
      model = want; effort = picked;
      emit({ type: 'options', options: options() });
      return null;
    }
    const end = waitTurnEnd();
    try {
      await s.request('turn/interrupt', { threadId: id, turnId: tid });
    } catch (e) {
      waiters = waiters.filter((w) => w !== end.resolve);
      throw e;
    }
    const stopped = await end.promise;
    if (String((stopped && stopped.turnId) || '') !== tid) throw new Error('The buffered turn is no longer active.');
    await stopSubagents();
    if (turnId || starting) throw new Error('The buffered turn is no longer the latest turn.');
    /* Its message as this conversation sent it, with its context; else as Codex keeps it, for one queued or sent
       elsewhere. */
    let input = lastStart && lastStart.id === tid ? lastStart.input : null;
    const more = lastStart && lastStart.id === tid && lastStart.more && lastStart.more.additionalContext ? { additionalContext: lastStart.more.additionalContext } : {};
    if (!input) {
      const r = await s.request('thread/turns/list', { threadId: id, limit: 1, itemsView: 'full' });
      const last = r && Array.isArray(r.data) ? r.data[0] : null;
      if (!last || String(last.id || '') !== tid) throw new Error('The buffered turn is no longer the latest turn.');
      const message = (Array.isArray(last.items) ? last.items : []).find((i) => i && i.type === 'userMessage');
      input = message && Array.isArray(message.content) && message.content.length ? message.content : null;
      if (!input) throw new Error('Buffered turn not found.');
    }
    try {
      await s.request('thread/revert', { threadId: id, beforeTurnId: tid });
    } catch (e) {
      if (!unknownMethod(e)) throw e;
      await s.request('thread/rollback', { threadId: id, numTurns: 1 });
    }
    replay = null;
    model = want; effort = picked;
    emit({ type: 'options', options: options() });
    const clientId = randomUUID();
    noteEchoed(clientId);
    return startTurn(input, { turnTrigger: 'safety_buffer_retry', ...more }, clientId);
  }

  /* Turns making memories from this conversation on or off (`mode` 'enabled' or 'disabled'), as Codex's /memories
     dialog's Generate memories does: Promise that rejects when Codex refuses. One made for a page that waits for its
     first message has no thread to tell: the switch stays here, and is kept for the next new conversation. */
  async function setMemoryMode(mode) {
    if (mode !== 'enabled' && mode !== 'disabled') throw new Error(`Unknown memory mode: ${mode}`);
    if (!opts.standby) await (await live()).request('thread/memoryMode/set', { threadId: id, mode });
    memoryState.generateMemories = mode === 'enabled';
  }

  /* Sets the conversation's memory switches (`m`: { useMemories?, generateMemories? }), as Codex's /memories dialog
     does: generateMemories with thread/memoryMode/set; useMemories only while no turn has run, Codex taking it as the
     thread starts, so that it is kept for the conversations started after this one (opts.keepMemories). Promise of
     whether Codex took them; the switches stay as they were when it did not. */
  async function setMemories(m) {
    const want = m && typeof m === 'object' ? m : {};
    let ok = true;
    if (typeof want.generateMemories === 'boolean' && want.generateMemories !== memoryState.generateMemories) {
      try {
        await setMemoryMode(want.generateMemories ? 'enabled' : 'disabled');
      } catch (e) {
        ok = false;
        log(`codex thread/memoryMode/set of ${id}: ${e.message}`);
      }
    }
    if (typeof want.useMemories === 'boolean' && want.useMemories !== memoryState.useMemories) {
      if (persisted) ok = false;
      else memoryState.useMemories = want.useMemories;
    }
    if (!persisted && typeof opts.keepMemories === 'function') {
      try { opts.keepMemories({ ...memoryState }); } catch (e) { log(`keeping the memory switches: ${e.message}`); }
    }
    return ok;
  }

  /* The turns before rollout place `before` (an earlierHistory event's), replayed as reload() replays the newest: after
     an earlierHistory event of their own while there are turns before them; [] when none is left there. */
  async function olderTurns(before) {
    const s = await live();
    const cursor = earlierCursors.get(before) || await cursorAt(s, id, before);
    if (!cursor) return [];
    const r = await readBefore(s, id, cursor, pageHead);
    const t = r && r.thread;
    const turns = (t && Array.isArray(t.turns) ? t.turns : []).filter((x) => x && x.id && !turnsGiven.has(String(x.id)));
    if (!turns.length) return [];
    for (const x of turns) turnsGiven.add(String(x.id));
    const page = { ...t, turns };
    /* Read once for the pages of a conversation this engine did not read from its end itself (a host took on its
       record): its metadata, its source and its first own turn. */
    if (!pageHead) {
      pageHead = metaOf(r);
      pageFork = await forkOf(s, t);
      if (pageFork && typeof opts.forkMade === 'function' && opts.forkMade()) {
        try { forkPart = { fork: pageFork, own: await firstOwnOf(s, t, pageFork) }; } catch (e) { log(`codex first own turn of fork ${id}: ${e.message}`); }
      }
    }
    const fork = pageFork;
    const events = markFork(review.markReviews(replayOf(fork && fork.sourcePath ? { ...page, sourcePath: fork.sourcePath } : page, true)), page,
      forkPart ? forkPart.fork : null, forkPart ? { own: forkPart.own, latest: false } : null);
    const earlier = r.earlier;
    if (!earlier) return events;
    earlierCursors.set(earlier.before, earlier.cursor);
    return [{ type: 'earlierHistory', before: earlier.before }, ...events];
  }

  /*
   * Edits the user's message `messageId` (a replayed userMessage's) and sends it again, as Codex's panel does: Codex
   * drops that message's turn and every later one (thread/revert), a `rewound` event { messageId } tells the page to
   * drop them too, and the message goes again with `text` in place of its words and whatever else it carried (images,
   * files) as it was, as a turn of trigger edit_user_message with the conversation's model and effort now. Rejects,
   * changing nothing, while a turn runs or when Codex has no turn for that message; once the history is reverted it
   * resolves as send() does.
   */
  async function editMessage(messageId, text) {
    if (disposed) throw new Error('The conversation is closed');
    if (turnId || starting || pending.size) throw new Error('Cannot edit a message while a turn is in progress.');
    const s = await live();
    const whole = await readWhole(s, id);
    let turn = null;
    let item = null;
    for (const t of (whole && whole.thread && Array.isArray(whole.thread.turns) ? whole.thread.turns : [])) {
      const found = (t.items || []).find((i) => i && i.type === 'userMessage' && String(i.id) === String(messageId));
      if (found) { turn = t; item = found; break; }
    }
    if (!turn) throw new Error('Codex has no turn that begins with that message.');
    await s.request('thread/revert', { threadId: id, beforeTurnId: String(turn.id) });
    replay = null;
    emit({ type: 'rewound', messageId: String(messageId) });
    const input = editedInput(item.content, text);
    const attachments = attachmentsOf(input);
    const clientId = randomUUID();
    lastUserAt = now();
    modelChangeRow();
    noteEchoed(clientId);
    emit({ type: 'userMessage', text: String(text == null ? '' : text), at: lastUserAt, ...(attachments.length ? { attachments } : {}), clientId });
    return startTurn(input, { turnTrigger: 'edit_user_message' }, clientId);
  }

  /* Starts a turn with `text`, which begins with NOTICE_HEAD, when no turn runs, nothing waits and no message is having
     its documents written: resolves with the turn's turnEnd, or with null when the notice was not sent. The notice ends
     with Agent Tower's end line (chat/src/notices.js withEnd), so that words the user types while it waits are not taken
     as part of it. */
  async function sendNotice(text) {
    if (disposed || replaying || opts.noFolder || opts.standby || turnId || starting || writing || pending.size || queued.length || noticeText !== null) return null;
    const body = withEnd(String(text || ''));
    noticeText = body;
    /* The notice's line is given as its turn starts, so its message is one this conversation gave. */
    const clientId = randomUUID();
    noteEchoed(clientId);
    const ev = await startTurn(inputOf(body), {}, clientId);
    /* The turn never started: a message that waited for it goes now. */
    if (noticeText === body) { noticeText = null; startQueued(); }
    return ev;
  }

  const interruptTurn = (tid) => server.request('turn/interrupt', { threadId: id, turnId: tid }).catch((e) => log(`codex turn/interrupt: ${e.message}`));

  /*
   * The user stops the conversation, as Codex's panel stops one. What the engine's parts do first (opts.beforeAbort: an
   * active goal is paused, so that Codex does not start its next turn toward it) comes before anything else; then each
   * request still waiting is answered (settleAll('stop')). With a turn running, turn/interrupt stops it: Codex ends the
   * turn at once, and the commands it runs go on as background work, as Codex leaves them. A turn whose turn/start Codex
   * has not answered yet is stopped once it has. With no turn, thread/backgroundTerminals/clean stops every command the
   * conversation left running, and the list is read again. Either way the turns its sub-agents still run are stopped
   * after (stopSubagents). Resolves once all that is through; it never rejects.
   */
  function abort() {
    for (const q of queued.splice(0)) { unwritten.delete(q.clientId); q.resolve({ type: 'turnEnd', turnId: '', reason: 'aborted', at: now() }); }
    const stopping = turnId;
    const onItsWay = !stopping && starting > 0;
    if (onItsWay) stopOnStart = true;
    const first = typeof opts.beforeAbort === 'function' ? Promise.resolve().then(opts.beforeAbort).catch((e) => log(`before the stop: ${e.message}`)) : Promise.resolve();
    return first.then(async () => {
      /* The answers go to Codex before the stop, as Codex's panel sends them: each is written once its request's
         promise settles, before the next turn of the event loop. */
      if (settleAll('stop')) await new Promise((r) => setImmediate(r));
      if (stopping) await interruptTurn(stopping);
      else if (!onItsWay) await stopAllBackground().then((r) => { if (!r.ok) log(`codex stop of ${id}'s background terminals: ${r.said}`); });
      await stopSubagents();
    }).catch((e) => log(`codex stop of ${id}: ${e.message}`));
  }

  /*
   * The turns this conversation's sub-agents still run, at any depth, as Codex's panel stops them after a stop: each
   * sub-agent it knows of (`children`, from its turns' events) and each Codex lists as spawned under it (thread/list with
   * ancestorThreadId, which gives descendants at any depth) whose status is active is stopped as that panel stops it:
   * the commands it left running, then its turn when in progress (subagent-stop.js stopChild). A sub-agent listed and
   * not active is left alone; one known and not listed is asked. After each is stopped come the engine's parts
   * (opts.afterSubagentStop: its active goal is paused, as Codex's panel pauses a sub-agent's goal once it has
   * interrupted it, so that Codex does not start its next turn toward it).
   */
  async function stopSubagents() {
    if (server.exited) return;
    const s = server;
    const listed = new Map();
    try {
      let cursor = null;
      for (let i = 0; i < SUBAGENT_PAGES; i++) {
        const r = await s.request('thread/list', { ancestorThreadId: id, sourceKinds: ['subAgentThreadSpawn'], sortKey: 'created_at', sortDirection: 'desc',
          limit: 200, useStateDbOnly: true, ...(cursor ? { cursor } : {}) });
        for (const t of (r && Array.isArray(r.data) ? r.data : [])) if (t && t.id && String(t.id) !== id) listed.set(String(t.id), t);
        cursor = r && r.nextCursor;
        if (!cursor) break;
      }
    } catch (e) {
      log(`codex thread/list of ${id}'s sub-agents: ${e.message}`);
    }
    const ids = new Set([...children.keys(), ...listed.keys()]);
    const after = (child) => (typeof opts.afterSubagentStop === 'function' ? Promise.resolve().then(() => opts.afterSubagentStop(child))
      .catch((e) => log(`after the stop of sub-agent ${child}: ${e.message}`)) : null);
    await Promise.all([...ids].filter((c) => { const t = listed.get(c); return !t || !t.status || t.status.type === 'active'; })
      .map((child) => stopChild(s, child, log).then(() => after(child))));
  }

  /* A request this conversation does not know, such as a dynamic tool's call, is answered with JSON-RPC's
     method-not-found error: Codex cannot read a null result as any of its replies. `from` ({ childId, title }) names
     the sub-agent a request came from, when it is one of this conversation's. */
  /* `how`, for a request an earlier conversation host asked (takeOver()): askedAt, when it was asked, from which the
     time left on a countdown is measured; at, the byte its line starts at; silent, for one whose
     event the conversation's record already has, which is not given again. */
  function onServerRequest(method, p, requestId, from = null, how = {}) {
    const key = String(requestId);
    /* A request read again from the output an earlier host read (replaying) is shown once more, as it went then. One
       answered then is not answered again, nor one answered then without asking. */
    const known = replaying && !how.silent ? asks.get(key) : null;
    if (known && known.quiet) return Promise.resolve(NO_ANSWER);
    if (known) { asks.delete(key); if (!known.settled && Number(known.askedAt) > 0) how = { ...how, askedAt: known.askedAt }; }
    noteAsk(method, requestId, p, from, how);
    return new Promise((resolve, reject) => {
      const add = (entry, ev) => {
        const shown = from ? { ...ev, subagent: { childId: String(from.childId), title: String(from.title || '') } } : ev;
        if (known && known.settled) {
          emit(shown);
          if (known.declined) userDeclined.add(known.declined);
          const { type: kind, ...was } = known.settled;
          const settled = { type: kind, requestId: key, ...was, ...(kind === 'questionSettled' ? { at: now() } : {}) };
          noteSettled(key, settled, known.declined);
          emit(settled);
          refreshWaiting();
          resolve(NO_ANSWER);
          return;
        }
        const kept = { ...entry, resolve, ...(from ? { from: String(from.childId) } : {}) };
        pending.set(key, kept);
        refreshWaiting();
        if (!how.silent) emit(shown);
        /* A request nobody has to answer is answered here when its time is up, as Codex's panel answers it. */
        if (entry.timeout) {
          const spent = Number(how.askedAt) > 0 ? Math.max(0, now() - Number(how.askedAt)) : 0;
          kept.timer = setTimeout(() => timedOut(key), Math.max(0, entry.timeout.ms - spent));
          if (typeof kept.timer.unref === 'function') kept.timer.unref();
        }
        save();
      };
      if (method === 'item/commandExecution/requestApproval' || method === 'execCommandApproval') {
        const legacy = method === 'execCommandApproval';
        const command = legacy ? (Array.isArray(p.command) ? p.command.join(' ') : String(p.command || '')) : approvalCommandOf(p);
        const network = !legacy && p.networkApprovalContext;
        /* The choices Codex offers, its rules among them; respondPermission() takes their ids. */
        const choices = legacy ? null : commandChoicesOf(p);
        /* Named as Codex's PermissionRequest hook names the same action, for the waiting notice, its chime and a
           supervisor. */
        const tool = !legacy && p.kind === 'writeStdin' ? 'write_stdin' : 'Bash';
        /* A host not on the network allowlist, named as Codex's panel names it: with its scheme for a web address. */
        const host = network ? String(network.host || '') : '';
        const destination = network && (network.protocol === 'http' || network.protocol === 'https') ? `${network.protocol}://${host}` : host;
        const request = network
          ? { kind: 'other', tool, summary: `Connect to ${destination}`, detail: `${host} isn't on the current network allowlist`,
            ...(destination !== host ? { destinationUrl: destination } : {}), ...permissionWords('network', { destination }, from) }
          : { kind: 'command', tool, summary: command || 'Run a command', command, ...(p.reason ? { detail: String(p.reason) } : {}),
            ...permissionWords('command', { reason: legacy ? '' : p.reason }, from) };
        if (!legacy && p.cwd) request.cwd = String(p.cwd);
        if (choices) request.choices = choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) }));
        add({ kind: 'permission', tool, choices, ...(p.itemId || p.callId ? { commandCall: String(p.itemId || p.callId) } : {}), answerFor: (d) => {
          const choice = choices && choices.find((c) => c.id === d);
          if (choice) return { decision: choice.answer };
          return legacy ? { decision: d === 'cancel' ? 'abort' : LEGACY_DECISION[d] || LEGACY_DENIED } : { decision: d === 'cancel' ? 'cancel' : DECISION[d] || 'decline' };
        } },
          { type: 'permission', requestId: key, request, ...(p.itemId || p.callId ? { toolId: String(p.itemId || p.callId) } : {}) });
        return;
      }
      if (method === 'item/fileChange/requestApproval' || method === 'applyPatchApproval') {
        const legacy = method === 'applyPatchApproval';
        const item = items.get(String(p.itemId || p.callId || ''));
        const paths = legacy ? Object.keys(p.fileChanges || {}) : ((item && item.changes) || []).map((c) => c.path);
        const diff = !legacy && item && item.changes && item.changes.length === 1 ? diffOfChange(item.changes[0], readFile) : null;
        /* Each file as Codex's panel lists it on the card: its path, the lines it adds and removes, and its diff, or that
           it is too large to preview. Like that card, this one says nothing of the reason Codex gives or of a folder it
           asks to write under for the rest of the conversation (grantRoot). */
        const files = legacy ? legacyFilesOf(p.fileChanges) : filesOf(item && item.changes);
        const request = { kind: 'edit', tool: 'apply_patch', summary: paths.length ? `Edit ${paths.join(', ')}` : 'Edit files', ...(paths[0] ? { path: paths[0] } : {}),
          ...(diff ? { diff } : {}), ...(files.length ? { files } : {}), ...permissionWords('edit', { count: paths.length }, from) };
        /* The same four answers as a command's: denying can let Codex carry on or stop the turn. */
        const choices = legacy ? null : fileChoicesOf();
        if (choices) request.choices = choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) }));
        add({ kind: 'permission', tool: 'apply_patch', choices, answerFor: (d) => {
          const choice = choices && choices.find((c) => c.id === d);
          if (choice) return { decision: choice.answer };
          return legacy ? { decision: d === 'cancel' ? 'abort' : LEGACY_DECISION[d] || LEGACY_DENIED } : { decision: d === 'cancel' ? 'cancel' : DECISION[d] || 'decline' };
        } },
          { type: 'permission', requestId: key, request, ...(p.itemId || p.callId ? { toolId: String(p.itemId || p.callId) } : {}) });
        return;
      }
      if (method === 'item/permissions/requestApproval') {
        const asked = p.permissions || {};
        const granted = {};
        if (asked.network) granted.network = asked.network;
        if (asked.fileSystem) granted.fileSystem = asked.fileSystem;
        const actions = permissionActionsOf(asked);
        /* Nothing to grant: Codex's panel answers such a request at once with nothing, rather than ask about it. */
        if (!actions.length) { noteQuiet(key); saveAfter(); resolve({ permissions: {}, scope: 'turn' }); return; }
        const sentence = actions.join(', ');
        /* The paths its question names, in that order, which Codex's panel draws each as a chip. */
        const paths = permissionPathsOf(asked);
        const request = { kind: 'other', tool: 'request_permissions', summary: sentence[0].toUpperCase() + sentence.slice(1), ...(p.reason ? { detail: String(p.reason) } : {}),
          ...(paths.length ? { paths } : {}), ...permissionWords('permissions', { actions }, from), choices: PERMISSION_CHOICES.map((c) => ({ id: c.id, label: c.label })) };
        add({ kind: 'permission', tool: 'request_permissions', choices: PERMISSION_CHOICES, answerFor: (d) => (d === 'allowOnce' || d === 'allowSession' ? { permissions: granted, scope: d === 'allowSession' ? 'session' : 'turn' } : { permissions: {}, scope: 'turn' }) },
          { type: 'permission', requestId: key, request, ...(p.itemId ? { toolId: String(p.itemId) } : {}) });
        return;
      }
      if (method === 'item/tool/requestUserInput') {
        const { questions, schema, message, own } = userInputFormOf(p.questions);
        const wait = questionWaitOf(method, p);
        /* Each question answered with the option picked, else the words typed in its own-answer box, as Codex's panel
           answers; one left empty is left out. */
        add({ kind: 'question', tool: 'question', source: 'requestUserInput', ...waitOf(wait), ...(wait.timeout ? { timeout: wait.timeout } : {}), answerFor: (action, content) => {
          if (action !== 'accept' || !content || typeof content !== 'object') return { answers: {} };
          const answers = {};
          for (const q of questions) {
            const v = content[q.id];
            let picked = (Array.isArray(v) ? v : [v]).filter((x) => x != null && String(x).trim()).map(String);
            const typed = own.has(q.id) ? String(content[own.get(q.id)] || '').trim() : '';
            if (!picked.length && typed) picked = [typed];
            if (picked.length) answers[q.id] = { answers: picked };
          }
          return { answers };
        } }, { type: 'question', requestId: key, message, schema, source: 'requestUserInput', at: now(), ...(p.itemId ? { toolId: String(p.itemId) } : {}), ...questionFields(wait) });
        return;
      }
      if (method === 'mcpServer/elicitation/request') {
        /* Codex's own elicitation to approve an MCP tool's call, with nothing to fill in: a permission request with the
           answers Codex keeps for the tool (once, this conversation, always), named as its hooks name the tool. */
        /* A server asking the user to open a page, as the Claude Code panel asks it: Open in browser, I'm done, continue
           or Decline. */
        const toolApproval = mcpApprovalOf(p);
        const approval = toolApproval || urlRequestOf(p);
        if (approval) {
          /* One with a countdown in its _meta is declined when the time is up, as Codex's panel declines any
             elicitation that has one, and does not make the conversation wait. */
          const countdown = questionWaitOf(method, p);
          const timed = countdown.timeout ? { blocking: false, timeout: countdown.timeout } : {};
          /* The call an approval is about, for the page to mark it as waiting: Codex's elicitation names its server and
             tool but not the call, so it is the last of that tool's calls still running. A link to open has none. */
          const call = toolApproval ? runningMcpCallOf(p.serverName, p._meta.tool_name) : null;
          add({ kind: 'permission', tool: approval.tool, choices: approval.choices, mcp: true, ...(approval.waitKind ? { waitKind: approval.waitKind } : {}), answerFor: approval.answerFor, ...timed },
            { type: 'permission', requestId: key, request: approval.request, ...(call ? { toolId: String(call.id) } : {}), ...(countdown.timeout ? { blocking: false, autoResolveMs: countdown.autoResolveMs } : {}) });
          return;
        }
        const form = p.mode !== 'url';
        const schema = form && p.requestedSchema && typeof p.requestedSchema === 'object' ? p.requestedSchema : { type: 'object', properties: {} };
        /* Codex suggesting settings for the task (approvals.js settingsAskOf) keeps its own words, which the page reads
           the current and proposed values from, as Codex's panel does. */
        const message = form && settingsAskOf(p) ? String(p.message)
          : [p.serverName ? `${p.serverName}: ${p.message || ''}` : String(p.message || ''), p.url ? String(p.url) : ''].filter(Boolean).join('\n');
        const wait = questionWaitOf(method, p);
        add({ kind: 'question', tool: (wait.approval && wait.approval.tool) || String(p.serverName || 'mcp'), source: 'elicitation', ...waitOf(wait), ...(wait.timeout ? { timeout: wait.timeout } : {}),
          answerFor: (action, content) => ({ action, content: action === 'accept' && form ? (content || {}) : null, _meta: null }) },
        { type: 'question', requestId: key, message, schema, source: 'elicitation', at: now(), ...questionFields(wait), ...(suggestionOf(p._meta) ? { suggestion: suggestionOf(p._meta) } : {}),
          ...(form && p.serverName ? { server: String(p.serverName), ...(mcpServerTitleOf(p.serverName) ? { serverTitle: mcpServerTitleOf(p.serverName) } : {}) } : {}) });
        return;
      }
      noteQuiet(key);
      saveAfter();
      reject({ code: METHOD_NOT_FOUND, message: `Method not found: ${method}` });
    });
  }

  /* `decision` is a PermissionDecision, or the id of one of the request's `choices`, which settles as the common
     decision closest to it and names the choice. With a denial, `opts` is the message telling Codex what to do
     instead. It is dropped for a sub-agent's request and for one that names no tool, such as an MCP server asking
     the user to open a link. */
  function respondPermission(requestId, decision, opts) {
    const p = pending.get(String(requestId));
    if (!p || p.kind !== 'permission') return false;
    pending.delete(String(requestId));
    answerGoes();
    p.resolve(p.answerFor(decision));
    refreshWaiting();
    const choice = p.choices && p.choices.find((c) => c.id === decision);
    const declined = p.commandCall && (choice ? choice.decision : decision) === 'deny' ? p.commandCall : '';
    if (declined) userDeclined.add(declined);
    const settled = { type: 'permissionSettled', requestId: String(requestId), decision: choice ? choice.decision : decision, ...(choice ? { choice: choice.id } : {}) };
    noteSettled(String(requestId), settled, declined);
    emit(settled);
    saveAfter();
    const words = settled.decision === 'deny' && !p.from && p.tool ? insteadOf(opts) : '';
    if (words) tellInstead(words, (choice ? choice.answer : decision) === 'cancel');
    /* Codex's panel counts the approvals of commands, file changes and permission requests given by hand in the
       conversation itself, in its default mode only (nudgeCounts); those of MCP tools and of its sub-agents do not
       count. */
    const suggest = p.mcp || p.from ? null : nudge.note(choice ? choice.decision : decision, nudgeCounts());
    if (suggest) {
      nudgeOpen = true;
      /* A row of its own for each suggestion, with the time it came, rather than one the page keeps as answered. */
      const at = now();
      nudgeRow = { ...suggest, id: `${suggest.kind}:${id}:${at}`, status: 'done' };
      emit({ type: 'other', ...nudgeRow, at });
    }
    return true;
  }

  function insteadOf(opts) {
    const said = opts && typeof opts === 'object' ? opts.message : opts;
    return typeof said === 'string' ? said.trim().slice(0, MAX_INSTEAD) : '';
  }
  /* The denial goes out through promise callbacks only (rpc.js answer), and those have all run before setImmediate
     fires, so Codex reads the denial first. While the
     turn runs the message is steered into it, whatever followUpQueueMode says; if Codex refuses the steer because the
     turn has just ended, the message starts a new turn. After a denial that stops the turn (`stops`,
     Codex's cancel) a steer would be refused, so the message waits for the turn to end and starts the next one. */
  function tellInstead(text, stops) {
    setImmediate(() => {
      if (disposed) return;
      const go = () => {
        if (disposed) return;
        send(text, { followUp: 'steer' }).then((ev) => {
          if (ev && ev.reason === 'error') log(`codex could not send what to do instead to ${id}: ${(ev.error && ev.error.message) || 'unknown'}`);
        });
      };
      if (stops && turnId) waitTurnEnd().promise.then(go); else go();
    });
  }

  /* A request answered without the user when its time ran out: it settles with `timedOut`. */
  function timedOut(key) {
    const p = pending.get(key);
    if (!p || !p.timeout) return;
    pending.delete(key);
    answerGoes();
    p.resolve(p.timeout.answer);
    refreshWaiting();
    const words = p.kind === 'permission' ? null : answerWordsOf(p, p.timeout.answer);
    const settled = p.kind === 'permission' ? { type: 'permissionSettled', requestId: key, decision: 'deny', timedOut: true }
      : { type: 'questionSettled', requestId: key, action: p.timeout.action, timedOut: true, at: now(), ...(words ? { answer: words } : {}) };
    noteSettled(key, settled);
    emit(settled);
    saveAfter();
  }

  /* What the model's questions (request_user_input) were answered with, as the page writes it again for the conversation
     opened anew: by question id, several answers joined with commas, as Codex's panel writes them; a replay's are the
     same (src/engines/codex/mapper.js historyEvents). */
  const answerWordsOf = (p, given) => {
    if (p.tool !== 'question' || !given || !given.answers || typeof given.answers !== 'object') return null;
    const out = {};
    for (const [k, v] of Object.entries(given.answers)) if (v && Array.isArray(v.answers) && v.answers.length) out[k] = v.answers.map(String).join(', ');
    return out;
  };

  /* A question the model asks (requestUserInput) dismissed with cancel, as Codex's panel's × and Esc dismiss it,
     stops the turn when the user has to answer it (it waits, and asks no tool's approval); one Codex answers by itself
     when nobody does is answered with nothing, as are a decline and an MCP server's form. */
  function respondQuestion(requestId, answer) {
    const p = pending.get(String(requestId));
    if (!p || p.kind !== 'question') return false;
    if (p.timer) clearTimeout(p.timer);
    const action = answer && ['accept', 'decline', 'cancel'].includes(answer.action) ? answer.action : 'cancel';
    pending.delete(String(requestId));
    const given = p.answerFor(action, answer && answer.content);
    answerGoes();
    p.resolve(given);
    refreshWaiting();
    const words = answerWordsOf(p, given);
    const settled = { type: 'questionSettled', requestId: String(requestId), action, at: now(), ...(words ? { answer: words } : {}) };
    noteSettled(String(requestId), settled);
    emit(settled);
    saveAfter();
    if (action === 'cancel' && p.source === 'requestUserInput' && p.blocking !== false && !p.waitKind && turnId) abort();
    return true;
  }

  function onNotification(method, p) {
    /* A later host replays the turn that begins now from this point, starting from the state the conversation had as
       it began (durable()). */
    if (method === 'turn/started') {
      const tid = String((p && p.turn && p.turn.id) || '');
      if (tid && tid === answeredTurn) answeredTurn = '';
      if (tid && !runTurn) { base = snapshot(); runTurn = { turnId: tid, from: lineAt(), asked: undefined, notice: noticeText }; }
      mapper.handle(method, p);
      save();
      return;
    }
    if (method === 'turn/completed') {
      const tid = String((p && p.turn && p.turn.id) || '');
      if (p.turn) completed = { id: String(p.turn.id || turnId || ''), resumable: resumableOf(p.turn) };
      mapper.handle(method, p);
      if (runTurn && (!tid || tid === runTurn.turnId)) { runTurn = null; base = null; turnKeptOver(); }
      save();
      return;
    }
    if (method === 'thread/queue/changed') { refreshQueue(); saveSoon(); return; }
    /* A piece of what a command prints, for a command of the running turn or one Codex runs on after its turn: on to
       the call's row as it comes (live-output.js). A replay has none; Codex's stored item has all of it. */
    if (method === 'item/commandExecution/outputDelta') {
      const key = String((p && p.itemId) || '');
      if (commands.has(key) || left.has(key)) liveOutput.add(key, p.delta);
      return;
    }
    /* The name a move to another channel gives a conversation sent no message yet is not its title (first-title.js). */
    if (method === 'thread/name/updated' && !persisted && p && p.threadName === firstTitle.UNSENT_NAME) return;
    if ((method === 'item/started' || method === 'item/completed') && p.item && p.item.type === 'userMessage' && p.item.clientId) {
      queuedStarted(p.item, posMs(p.startedAtMs) || posMs(p.completedAtMs) || now());
      leftQueue(String(p.item.clientId));
    }
    if ((method === 'item/started' || method === 'item/completed') && p.item) {
      const key = String(p.item.id || '');
      const of = String(p.turnId || '');
      /* A command the clean stopped is forgotten there with its item/completed, whichever way it comes. */
      const stoppedByClean = method === 'item/completed' && cleaned.delete(key);
      if (stoppedByClean || left.has(key) || (of && of !== turnId && ended.has(of))) { lateItem(method, p); return; }
      if (p.item.type === 'commandExecution' && key) noteCommand(method, p);
    }
    if ((method === 'item/started' || method === 'item/completed') && p.item && p.item.type === 'fileChange') items.set(String(p.item.id), p.item);
    /* An MCP tool's call while it runs, which an approval Codex asks of it is about (runningMcpCallOf). */
    if ((method === 'item/started' || method === 'item/completed') && p.item && p.item.type === 'mcpToolCall' && p.item.id) {
      if (method === 'item/started') items.set(String(p.item.id), p.item);
      else items.delete(String(p.item.id));
    }
    if (method === 'serverRequest/resolved') {
      const key = String(p.requestId);
      const entry = pending.get(key);
      if (entry) {
        pending.delete(key);
        if (entry.timer) clearTimeout(entry.timer);
        entry.resolve(entry.answerFor('cancel'));
        refreshWaiting();
        const ev = entry.kind === 'permission' ? { type: 'permissionSettled', requestId: key, decision: 'deny' } : { type: 'questionSettled', requestId: key, action: 'cancel', at: now() };
        noteSettled(key, ev);
        emit(ev);
        save();
      }
      return;
    }
    if (method === 'thread/status/changed' && p.status && p.status.type !== 'active' && turnId) return;
    /* A count while no turn runs is the one Codex sends as it loads the conversation, read back from its rollout: its
       context in use holds, its window is the last run's. The page gets the window Codex works with now, or none. */
    if (method === 'thread/tokenUsage/updated' && !turnId && !starting && p.tokenUsage && typeof p.tokenUsage === 'object') {
      const now = typeof opts.windowNow === 'function' ? Number(opts.windowNow()) || 0 : 0;
      mapper.handle(method, { ...p, tokenUsage: { ...p.tokenUsage, modelContextWindow: now || null } });
      return;
    }
    /* Codex's own panel, or another client, or this conversation, changed the conversation's settings. A pick made here
       that Codex has not taken yet overrides what it reports, as Codex's panel reapplies the settings it defers over
       the ones Codex reports: an update answered after a later pick was made, or the first of two picks made at once,
       does not undo the later one. */
    if (method === 'thread/settings/updated') {
      const t = p.threadSettings && typeof p.threadSettings === 'object' ? p.threadSettings : {};
      if (typeof t.cwd === 'string' && t.cwd && t.cwd !== thread.cwd) { thread.cwd = t.cwd; loadPicks(); }
      if (typeof t.modelProvider === 'string' && t.modelProvider) thread.modelProvider = t.modelProvider;
      const m = typeof t.model === 'string' && !held.has('model') ? modelIdOf(t.model) : model;
      const e = typeof t.effort === 'string' && !held.has('effort') ? t.effort : effort;
      let changed = m !== model || e !== effort;
      const was = model;
      model = m; effort = e;
      notePick(was);
      const cm = t.collaborationMode && typeof t.collaborationMode === 'object' && !held.has('collaborationMode') ? (t.collaborationMode.mode === 'plan' ? 'plan' : 'default') : collab;
      if (cm !== collab) { collab = cm; changed = true; }
      if (t.approvalPolicy && !held.has('mode')) {
        const next = { approvalPolicy: t.approvalPolicy, sandbox: t.sandboxPolicy || (policy && policy.sandbox) || null,
          approvalsReviewer: t.approvalsReviewer || (policy && policy.approvalsReviewer) || 'user',
          ...(t.activePermissionProfile && t.activePermissionProfile.id ? { profile: String(t.activePermissionProfile.id) } : {}) };
        if (JSON.stringify(next) !== JSON.stringify(policy)) { policy = next; mode = modeOf(policy); changed = true; if (mode !== 'ask') nudgeOpen = false; }
      }
      if (changed) emit({ type: 'options', options: options() });
      saveSoon();
      return;
    }
    mapper.handle(method, p);
  }

  /* ---------- what a later conversation host needs to take over the conversation (index.js adopt()) ---------- */

  /* The counts of turn-starting requests on their way (starting, asking) are not kept: a later host counts them from
     the requests the checkpoint keeps (reqs), whose answers it reads again. */
  /* How many ids a snapshot keeps of each list of ids: the newest ones. */
  const SNAPSHOT_IDS = 100;
  const newest = (set, n = SNAPSHOT_IDS) => [...set].slice(-n);
  /* The conversation's own bookkeeping, against which what Codex says next is read: taken as a turn begins (base), for
     a later host to replay that turn from its start. No message's words: the notice a turn is for is the engine's
     own. */
  function snapshot() {
    return {
      title, lastUserAt, lastReplyAt, replyBefore, resumable, asksOpen, asksAsked, queuePaused, pausedAt, queueRestarted, historyRead, firstNamed,
      echoed: newest(echoed), recorded: newest(recorded), dequeued: newest(dequeued), ended: [...ended], gone: newest(gone), cleaned: newest(cleaned),
      turnsBegun, compactionsAsked, noticeText,
      children: [...children], childRunning: [...childRunning], left: [...left.values()].map((c) => ({ ...c })), mine: [...mine.keys()],
      modelBefore, commandsSaid, completed, mapper: mapper.snapshot(),
    };
  }
  /* The conversation's current settings, which replaying a turn does not reset. */
  function settingsNow() {
    return { persisted, model, effort, policy, mode, collab, leftPlan, turnSettings, sandboxLeft, windowSent, settingsKept, codexQueue, terminals,
      memories: { ...memoryState }, nudgeOpen, nudge: nudge.snapshot(), channel };
  }
  /* The thread as the engine opens it, without its turns and the words of its first message. */
  function threadKept() {
    const out = {};
    for (const [k, v] of Object.entries(thread)) if (k !== 'turns' && k !== 'preview') out[k] = v;
    out.cwd = String(thread.cwd || '');
    return out;
  }
  /* Records a request from the app-server for the checkpoint as it arrives. */
  /* `rpcId` as the app-server gave it, the answer going back under the same id. */
  function noteAsk(method, rpcId, p, from, how = {}) {
    asks.set(String(rpcId), { rpcId, method, at: Number.isFinite(how.at) ? how.at : lineAt(), askedAt: Number(how.askedAt) > 0 ? Number(how.askedAt) : now(), params: p,
      ...(from ? { from: { childId: String(from.childId), title: String(from.title || '') } } : {}), settled: null, declined: '', quiet: false });
  }
  /* It was answered here or settled elsewhere; `ev` is its permissionSettled or questionSettled event. */
  function noteSettled(key, ev, declined = '') {
    const a = asks.get(key);
    if (!a) return;
    /* Between turns no later host replays it, so it is not kept. */
    if (!runTurn) { asks.delete(key); return; }
    const { type, requestId, at, ...rest } = ev;
    a.settled = { type, ...rest };
    a.params = undefined;
    if (declined) a.declined = declined;
  }
  /* Answered under the engine's rules as it came, without asking anyone. */
  function noteQuiet(key) {
    const a = asks.get(key);
    if (!a) return;
    if (!runTurn) { asks.delete(key); return; }
    a.quiet = true;
    a.params = undefined;
  }
  /* The options of a request that starts or joins a turn, kept for the checkpoint from before it is written until its
     turn is told (reqs); once the request is on its way, its message leaves `unwritten`. */
  function tracked(method, clientId = '') {
    let rid = 0;
    return {
      onId: (x) => { rid = x; reqs.set(x, { id: x, method, clientId: String(clientId || ''), answeredAt: null }); if (clientId) unwritten.delete(clientId); save(); },
      onAnswer: (at) => { const r = reqs.get(rid); if (r) r.answeredAt = at; saveSoon(); },
      /* Its answer has been taken: kept only if the answer came during the running turn, which a later host replays
         from its start. */
      done: () => { const r = reqs.get(rid); if (r && r.answeredAt !== null && (!runTurn || r.answeredAt < runTurn.from)) reqs.delete(rid); },
    };
  }
  /* Once a turn is over, only its requests still open and the requests sent still waiting for an answer are kept. */
  function turnKeptOver() {
    for (const [k, a] of [...asks]) if (a.settled || a.quiet) asks.delete(k);
    for (const [k, r] of [...reqs]) if (r.answeredAt !== null) reqs.delete(k);
  }
  /* This conversation in the checkpoint (checkpoint.js): its thread, its settings, its state from when its running turn
     began (or its state now, between turns), the byte where that turn began, the turn itself, and the requests asked of
     the conversation and sent by it. A request still open keeps its parameters, so that it can be asked again when no
     line read again asks it (adopt(): one asked between turns, or in a turn whose start is no longer kept). */
  function durable() {
    /* Between turns, the byte past the last line read, also while that line is being taken: a checkpoint written then
       has no mark of the conversation host's journal (index.js checkpointOf). */
    const from = runTurn ? runTurn.from : (server && server.rpc ? Number(server.rpc.offset) || 0 : 0);
    /* A turn Codex has answered turn/start with and whose turn/started is not read yet runs, asked for here. It is kept
       as the turn that runs, with the state and byte of now: a later host reads its turn/started as the start of a turn
       it asked for, and tells it from Codex's record when that line is no longer kept. */
    const answered = answeredNow();
    return {
      thread: threadKept(),
      now: settingsNow(),
      base: runTurn && base ? base : snapshot(),
      turnFrom: from,
      turn: runTurn ? { turnId: runTurn.turnId, asked: runTurn.asked !== false, ...(runTurn.notice !== null && runTurn.notice !== undefined ? { notice: runTurn.notice } : {}) }
        : answered ? { turnId: answered, asked: true, ...(noticeText !== null ? { notice: noticeText } : {}) } : null,
      asks: [...asks.values()].map((a) => {
        const out = { ...a };
        if (a.settled || a.quiet) delete out.params;
        return out;
      }),
      reqs: [...reqs.values()].filter((r) => r.answeredAt === null || (runTurn && r.answeredAt >= from)).map((r) => ({ ...r })),
    };
  }

  function options() {
    const entries = typeof opts.models === 'function' ? opts.models() : [];
    const current = entries.find((m) => m.id === model || m.model === model);
    const efforts = current && Array.isArray(current.supportedReasoningEfforts) ? current.supportedReasoningEfforts : [];
    const out = [];
    const names = typeof opts.channels === 'function' ? opts.channels() : [];
    if (names.length > 1) out.push({ id: 'channel', name: 'Channel', value: channel || names[0], values: names.map((n) => ({ value: n, name: n })) });
    if (efforts.length) {
      out.push({ id: 'effort', name: 'Effort', value: effort || String(current.defaultReasoningEffort || ''),
        values: efforts.map((e) => ({ value: String(e.reasoningEffort), name: String(e.reasoningEffort), ...(e.description ? { description: e.description } : {}) })) });
    }
    /* With Codex's permission profiles and requirements read (permission-picks.js), the menu is the one Codex's
       composer gives: a profile of config.toml's own is a value `profile:<id>` of kind 'profile', and a choice the
       requirements or config.toml rule out has `disabledBy` ('requirements', 'sandbox' or 'required'). The
       conversation's own mode where the menu does not list it (Custom where config.toml sets no approval settings, a
       profile the requirements leave out) is a value `listed: false`: the button names it, and the menu has no row for
       it, so that none is lit. */
    const menu = menuNow();
    const picked = modeNow();
    const values = !menu ? MODES.map((m) => ({ ...m })) : menu.entries.map((e) => {
      const off = e.disabled ? { disabledBy: e.disabled } : {};
      if (e.kind === 'mode') return { ...MODES.find((m) => m.value === e.mode), ...off };
      if (e.kind === 'profile') return { value: `profile:${e.id}`, name: e.id, description: e.description, kind: 'profile', ...off };
      return { ...CUSTOM, ...off };
    });
    if (picked === 'custom' && !values.some((v) => v.value === 'custom')) values.push({ ...CUSTOM, listed: false });
    if (picked.startsWith('profile:') && !values.some((v) => v.value === picked)) values.push({ value: picked, name: picked.slice(8), description: '', kind: 'profile', listed: false });
    out.push({ id: 'mode', name: 'Mode', value: picked, values });
    const kinds = presets().filter((x) => x && (x.mode === 'plan' || x.mode === 'default'));
    if (kinds.some((x) => x.mode === 'plan')) {
      out.push({ id: 'collaborationMode', name: 'Plan mode', value: collab,
        values: kinds.map((x) => ({ value: x.mode, name: String(x.name || x.mode), ...(x.mode === 'plan' ? { description: 'Codex works out a plan with you and changes nothing until you say to implement it' } : {}) })) });
    }
    return out;
  }

  /* Puts the conversation in collaboration mode `m`, in its settings at once where Codex keeps them. */
  async function setCollab(m) {
    if (m !== 'plan' && m !== 'default') return false;
    if (m === collab) return false;
    /* Judged before the update, whose thread/settings/updated may come first. */
    const fromPlan = collab === 'plan';
    const apply = () => { leftPlan = fromPlan && m === 'default'; collab = m; };
    if (!(await updateSettings({ collaborationMode: m }, { collaborationMode: collabOf(m) }, { onTaken: apply }))) apply();
    return true;
  }

  /* Puts the conversation in mode `m` of MODES: Codex's settings for it, and with a turn running, its reviewer for that
     turn too. The mode is kept as the one picked last on this machine (opts.keepMode), which Codex's composer gives the
     conversations started after it and shows in other conversations in place of theirs (keptOver). A mode picked while
     an earlier pick waits for Codex's answer (Shift+Tab pressed again on the page, say) goes to Codex even when it is
     the mode the conversation still has, and a late answer to the earlier pick does not undo the later one
     (modeAsks). */
  async function setMode(m) {
    const menu = menuNow();
    const want = settingsOf(m, menu);
    if (!want) return false;
    const target = policyOfMode(m);
    const keep = () => { if (typeof opts.keepMode === 'function') { try { opts.keepMode(m); } catch (e) { log(`keeping the mode ${m}: ${e.message}`); } } };
    if (!modeAsks.waiting && mode === m && JSON.stringify({ ...target, sandbox: null }) === JSON.stringify({ ...(policy || {}), sandbox: null }) && !turnSettings) { keep(); return false; }
    const n = ++modeAsks.picks;
    /* Judged before the update: Codex's thread/settings/updated for it may come before its answer is read. */
    const reviewerChanged = !policy || policy.approvalsReviewer !== want.approvalsReviewer;
    /* From here on the page shows this pick, also in the options sent when the kept mode changes. */
    const waits = settingsKept;
    let waiting = waits;
    if (waits) { modeAsks.waiting += 1; modeAsks.latest = m; }
    /* This pick is no longer waiting for Codex's answer. */
    const answered = () => {
      if (!waiting) return;
      waiting = false;
      modeAsks.waiting -= 1;
      if (!modeAsks.waiting) modeAsks.latest = '';
    };
    /* The conversation in mode `m`, unless a later pick was answered first. Where Codex took the pick this runs as its
       answer is read, before the lines read in the same chunk after it: a thread/settings/updated among them (another
       client's change right after) then counts, and nothing set here afterwards undoes it. */
    let applied = false;
    const apply = (took) => {
      if (n < modeAsks.answered) return;
      if (took && n > modeAsks.answered) turnSettings = null;
      modeAsks.answered = n;
      if (!settingsKept) turnSettings = { ...want };
      policy = target;
      mode = m;
      sandboxLeft = false;
      if (m !== 'ask') nudgeOpen = false;
      applied = true;
    };
    keep();
    const pick = { mode: { mode: m, settings: { ...want } } };
    if (waits) {
      let took = false;
      try {
        took = await updateSettings(pick, want, { onTaken: () => { answered(); apply(true); } });
        if (took && turnId && reviewerChanged) {
          await (await live()).request('turn/settings/update', { threadId: id, turnId, approvalsReviewer: want.approvalsReviewer }).catch((e) => log(`codex turn/settings/update of ${id}: ${e.message}`));
        }
      } finally {
        answered();
      }
      /* No thread/settings/update here: the pick goes with the next turn/start. */
      if (!took) apply(false);
    } else {
      hold(pick);
      apply(false);
    }
    return applied;
  }

  /* Puts the conversation in permission profile `pid` of config.toml's own, as Codex's panel does: the profile alone,
     whose settings Codex reports back. One made for a page that waits for its first message keeps it here. */
  async function setProfile(pid) {
    if (!pid || (policy && policy.profile === pid)) return false;
    if (!settingsKept && !opts.standby) return false;
    /* Where Codex keeps it, as its answer is read (askSettings). */
    const apply = () => {
      policy = { ...(policy || { approvalPolicy: 'on-request', sandbox: null, approvalsReviewer: 'user' }), profile: pid };
      mode = modeOf(policy);
      sandboxLeft = false;
    };
    if (opts.standby) { apply(); return true; }
    return askSettings({ permissions: pid }, (e) => { if (!e) apply(); });
  }

  /* Puts the conversation in config.toml's own approval settings, as Codex's composer does when Custom is picked:
     its approval policy, reviewer and sandbox, the sandbox writing to the conversation's workspace roots as well as
     the ones config.toml names. One made for a page that waits for its first message keeps them here. */
  async function setCustom() {
    if (!picks || (!settingsKept && !opts.standby)) return false;
    const own = permissionPicks.configSettings(picks.config);
    const roots = policy && policy.sandbox && policy.sandbox.type === 'workspaceWrite' && Array.isArray(policy.sandbox.writableRoots) ? policy.sandbox.writableRoots
      : thread.cwd ? [String(thread.cwd)] : [];
    const sandbox = own.sandbox.type === 'workspaceWrite' ? { ...own.sandbox, writableRoots: [...roots, ...own.sandbox.writableRoots] } : own.sandbox;
    /* Where Codex keeps them, as its answer is read (askSettings). */
    const apply = () => {
      policy = { approvalPolicy: own.approvalPolicy, sandbox, approvalsReviewer: own.approvalsReviewer };
      mode = modeOf(policy);
      sandboxLeft = false;
      turnSettings = null;
      if (mode !== 'ask') nudgeOpen = false;
    };
    if (opts.standby) { apply(); return true; }
    return askSettings({ approvalPolicy: own.approvalPolicy, approvalsReviewer: own.approvalsReviewer, sandboxPolicy: sandbox }, (e) => { if (!e) apply(); });
  }

  /* Reads the permission choices (permission-picks.js) and gives the page the menu; where the requirements make the
     model run with automatic review, the conversation is moved to Approve for me, as Codex's panel moves it. */
  /* The first reading has ended, however it went; the options are sent again unless the caller sends them (`told`). */
  function picksDone(told) {
    if (picksSettled || disposed) return;
    picksSettled = true;
    settlePicks();
    if (!told) emit({ type: 'options', options: options() });
  }
  function loadPicks() {
    if (disposed) return;
    Promise.resolve().then(live).then((s) => permissionPicks.readPicks(s, String(thread.cwd || ''), { now })).then(async (p) => {
      if (disposed) return;
      if (!p) { picksDone(false); return; }
      picks = p;
      const menu = menuNow();
      if (menu.required && mode !== menu.required && MODE_SETTINGS[menu.required]) await setMode(menu.required).catch((e) => log(`codex mode ${menu.required} for ${id}: ${e.message}`));
      if (disposed) return;
      const first = !picksSettled;
      if (first) { picksSettled = true; settlePicks(); }
      emit({ type: 'options', options: options() });
    }).catch((e) => { log(`codex permission profiles for ${id}: ${e.message}`); picksDone(false); });
  }

  async function setOption(optionId, value) {
    if (optionId === 'channel') {
      if (!value || value === channel) return;
      if (typeof opts.moveTo !== 'function') throw new Error('The channel of this conversation cannot be changed');
      if (turnId || starting) throw new Error('Wait for the turn to end before changing the channel.');
      /* Its app-server stops once no conversation is loaded in it, ending what the conversation left running there. */
      if (worksHere()) throw new Error('Commands or subagents this conversation left running, or a request waiting for your answer, keep the channel from changing. Wait for them to end, or stop them first.');
      if (moving) throw new Error('This conversation is already changing channel. Wait for that to end.');
      const move = opts.moveTo(String(value), { persisted });
      moving = move;
      try {
        server = await move;
        skipBefore = 0;
        channel = String(value);
        serverChanged();
      } finally {
        if (moving === move) moving = null;
      }
      /* The new channel's Codex may list other models: its pages list them again (listModels). */
      emit({ type: 'options', options: options() });
      emit({ type: 'modelsChanged' });
      return;
    } else if (optionId === 'effort') {
      effort = String(value || '');
      keepSettings({ model, effort });
      if (opts.standby) keepForNew();
    } else if (optionId === 'mode' && value === 'custom') {
      /* Custom picked from the menu, where config.toml's settings are offered; the conversation's own Custom, which
         the menu does not list, is nothing to set. */
      const listed = menuNow() && menuNow().entries.find((e) => e.kind === 'custom');
      if (!listed || listed.disabled || modeNow() === 'custom' || !(await setCustom())) return;
    } else if (optionId === 'mode' && (MODE_SETTINGS[value] || /^profile:./.test(String(value || '')))) {
      const menu = menuNow();
      const listed = menu && menu.entries.find((e) => (e.kind === 'mode' && e.mode === value) || (e.kind === 'profile' && `profile:${e.id}` === value));
      if (menu && (!listed || listed.disabled)) return;
      if (!(await (MODE_SETTINGS[value] ? setMode(value) : setProfile(String(value).slice(8))))) return;
    } else if (optionId === 'collaborationMode' && presets().some((x) => x && x.mode === value)) {
      if (!(await setCollab(value))) return;
    } else return;
    emit({ type: 'options', options: options() });
  }

  return {
    id,
    get cwd() { return String(thread.cwd || ''); },
    get title() { return title; },
    /* The engine is about to rename the conversation (index.js renameSession). */
    _renameAsked() { renamesAsked += 1; },
    get status() { return turnStatus === 'idle' && asksOpen ? 'waiting' : turnStatus; },
    get waitingTool() { return turnStatus === 'idle' && asksOpen ? 'question' : waitingTool; },
    get waitingKind() { return turnStatus === 'idle' && asksOpen ? 'question' : waitingKind; },
    /* Whether a turn runs or is waited for: `status` alone may be 'waiting' with none, for questions in a reply. */
    get turnRunning() { return turnStatus !== 'idle'; },
    /* A message steered into the running turn has a userMessageTaken of its clientId once Codex answered its
       turn/steer (src/delivery-receipt.js). */
    get steerSignal() { return true; },
    get lastUserAt() { return lastUserAt; },
    get lastReplyAt() { return lastReplyAt; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /* For the parts of the engine in files of their own (features.js) that add events of their own, such as pending. */
    _emit: (ev) => { if (!disposed) emit(ev); },
    _isDisposed: () => disposed,
    send,
    abort,
    /* The effort goes with the model as Codex's composer has it (effort-pick.js). `how.forNew` false: a model set for this
       conversation alone, not picked in its model menu, which the conversations started after it do not take
       (keepForNew). */
    async setModel(m, how = {}) {
      const was = model;
      model = modelIdOf(m);
      notePick(was);
      const entries = typeof opts.models === 'function' ? opts.models() : [];
      const entryOf = (id) => entries.find((x) => x.id === id || x.model === id) || null;
      const entry = entryOf(model);
      if (entry && model !== was) effort = effortAfterPick({ from: entryOf(was), effort, to: entry });
      keepSettings({ model, effort });
      if (model !== was && !(how && how.forNew === false)) keepForNew();
      emit({ type: 'options', options: options() });
      const menu = menuNow();
      if (menu && menu.required && mode !== menu.required && MODE_SETTINGS[menu.required]) {
        setMode(menu.required).then(() => emit({ type: 'options', options: options() }), (e) => log(`codex mode ${menu.required} for ${id}: ${e.message}`));
      }
    },
    getModel: () => (model ? `codex/${model}` : ''),
    /* The engine has listed Codex's models since the conversation opened: its options, the efforts among them, again. */
    modelsListed() { emit({ type: 'options', options: options() }); },
    /* The models of the channel the conversation is on now, as its pages list them in their model menu and name them
       on their model pill: channels can run Codexes with models of their own, and the engine's listModels() is the
       first channel's. A change of channel, or of its settings, says the list may have changed (modelsChanged). */
    listModels: () => (typeof opts.listModels === 'function' ? Promise.resolve(opts.listModels()) : Promise.resolve([])),
    preferEffort(value) { return setOption('effort', value); },
    /* Leaves plan mode and asks Codex to carry out the plan it proposed, as Codex's panel does when its plan is accepted:
       `edited`, when given, is the plan as the user changed it, sent in place of the one proposed. Resolves as send(). */
    async implementPlan(edited) {
      if (collab === 'plan') { await setCollab('default'); emit({ type: 'options', options: options() }); }
      const text = typeof edited === 'string' && edited.trim() ? `PLEASE IMPLEMENT THIS PLAN:\n${edited}` : 'Please implement the plan.';
      return send(text);
    },
    options,
    setOption,
    /* Whether Codex runs this conversation's tools without asking: an approval policy of never with full access, in
       Full access or in settings or a profile of its own, whoever reviews approvals; null
       while Codex has reported no settings. */
    runsUnasked() {
      if (sandboxReadOnly()) return false;
      if (!policy) return null;
      const full = (policy.sandbox && policy.sandbox.type === 'dangerFullAccess') || policy.profile === ':danger-full-access';
      return policy.approvalPolicy === 'never' && !!full;
    },
    /* Whether Codex keeps a thread of the conversation: one opened from Codex's records, or one that has had a turn.
       A new one has none until its first message starts a turn, as a new tab of Codex's own extension has none. */
    hasThread: () => persisted,
    /* The approval settings the next turn runs with, as Codex writes them: { approvalPolicy, sandbox, approvalsReviewer,
       profile? } (profile: the permission profile's id, when there is one); null while Codex has reported none. Read
       only's while sandboxReadOnly() holds. */
    policy() {
      if (sandboxReadOnly()) return policyOfSettings(SANDBOX_READ_ONLY);
      return policy ? { approvalPolicy: policy.approvalPolicy, sandbox: policy.sandbox ? { ...policy.sandbox } : null, approvalsReviewer: policy.approvalsReviewer || 'user',
        ...(policy.profile ? { profile: policy.profile } : {}) } : null;
    },
    commands: commandList,
    refreshCommands,
    /* ideContext: a message may carry the IDE's state for the model (contextOf). `text`: a text file goes as a file
       Codex reads (documents.js); no `pdf`, since Codex cannot read one. */
    attachments: () => ({ images: true, files: true, selection: true, ideContext: true, text: true, anyFile: true }),
    respondPermission,
    respondQuestion,
    /* A conversation opened again may have commands that its earlier opening left running in this app-server; they
       are looked for once its history has been read. */
    async history(o) {
      if (o && Number.isInteger(o.before)) return olderTurns(o.before);
      if (opts.existing && !historyRead) {
        historyRead = true;
        Promise.resolve().then(checkBackground).catch(() => {});
        Promise.resolve().then(refreshQueue).then(restartQueue).catch((e) => log(`codex queue of ${id} as it opened again: ${e.message}`));
      }
      if (replay) return replay.slice();
      if (!persisted) return [];
      return this.reload();
    },
    /* A fork's turns taken over have their source's figures, and the replay of one this engine made says where it goes
       on from its source (forked.js). */
    async reload() {
      let r;
      let s;
      try {
        s = await live();
        r = await readLatest(s, id);
      } catch (e) {
        /* The page says it could not load the messages, with a Retry that reads them again (reload). */
        emit({ type: 'historyFailed', message: String((e && e.message) || e || 'Codex could not read the conversation'), at: now() });
        throw e;
      }
      const t = r && r.thread;
      if (t && typeof t.path === 'string' && t.path) thread.path = t.path;
      const fork = await forkOf(s, t);
      const made = typeof opts.forkMade === 'function' && opts.forkMade();
      const earlier = r && r.earlier;
      earlierCursors.clear();
      turnsGiven.clear();
      pageHead = null;
      pageFork = fork;
      forkPart = null;
      let part = null;
      if (earlier) {
        pageHead = metaOf(r);
        earlierCursors.set(earlier.before, earlier.cursor);
        if (made && fork) {
          try { forkPart = { fork, own: await firstOwnOf(s, t, fork) }; } catch (e) { log(`codex first own turn of fork ${id}: ${e.message}`); }
        }
        if (forkPart) part = { own: forkPart.own, latest: true };
      }
      for (const x of (t && Array.isArray(t.turns) ? t.turns : [])) if (x && x.id) turnsGiven.add(String(x.id));
      const events = markFork(review.markReviews(replayOf(fork && fork.sourcePath ? { ...t, sourcePath: fork.sourcePath } : t)), t, made && (!earlier || part) ? fork : null, part);
      replay = earlier ? [{ type: 'earlierHistory', before: earlier.before }, ...events] : events;
      /* The conversation host gives its journal a new epoch once this returns: the checkpoint's mark of the journal is
         taken again after that. */
      saveSoon();
      return replay.slice();
    },
    checkBackground: () => Promise.all([checkBackground(), family ? Promise.resolve().then(() => family.check()).catch((e) => log(`codex sub-agent commands of ${id}: ${e.message}`)) : null]).then(() => {}),
    /* The commands Codex still runs after their turn, oldest first: { id (the call's item id), command, cwd,
       processId (Codex's id for stopBackground), startedMs, pid (only where Codex gives one) }; and the commands its
       sub-agents run, each also with `threadId` and `subagent` (its title). */
    /* The commands Codex's unified exec runs in the running turn, started and not ended, oldest first: { id, command,
       cwd, processId, startedMs }. */
    turnCommands: () => [...commands.values()].filter((c) => c.unified)
      .map((c) => ({ id: c.id, command: c.title, cwd: c.cwd, processId: c.processId, startedMs: c.startedMs })).sort((a, b) => a.startedMs - b.startedMs),
    /* The conversation's rollout as Codex names it, or '' while it has named none. */
    rolloutPath: () => String(thread.path || ''),
    /* For permission-picks.js: reads Codex's permission profiles and requirements for the mode menu. */
    _loadPicks: () => loadPicks(),
    /* For the engine (index.js): the mode picked last on this machine changed, which the menu may show (keptOver). */
    _keptModeChanged: () => { if (!disposed) emit({ type: 'options', options: options() }); },
    /* For windows-sandbox.js: whether the conversation's channel has Codex's Windows sandbox to set up or update now
       (sandboxReadOnly). When that changes the mode the page shows, the page gets the options again. */
    _sandboxReadOnly: (on) => {
      const v = on === true;
      if (disposed || v === sandboxWants) return;
      const was = modeNow();
      sandboxWants = v;
      if (modeNow() !== was) emit({ type: 'options', options: options() });
    },
    backgroundWork: () => [...left.values()]
      .map((c) => ({ id: c.id, command: c.title, cwd: c.cwd, processId: c.processId, startedMs: c.startedMs, ...(c.pid ? { pid: c.pid } : {}) }))
      .concat(family ? family.list() : []).sort((a, b) => a.startedMs - b.startedMs),
    /* Stops the command of backgroundWork() whose id is `itemId`: Promise of { ok, said }, `said` a sentence for the user
       when nothing was stopped. */
    stopBackground: (itemId) => (family && family.owns(itemId) ? family.stop(itemId) : stopBackground(itemId)),
    /* Stops every command of backgroundWork() at once: Promise of { ok, said }, as stopBackground's. */
    async stopAllBackground() {
      const [own, kin] = await Promise.all([stopAllBackground(), family ? family.stopAll() : null]);
      if (!kin) return own;
      return { ok: own.ok && kin.ok, said: [own.said, kin.said].filter(Boolean).join(' ') };
    },
    /* For src/engines/codex/subagent-work.js: the commands of this conversation's sub-agents. */
    _familyWork: (f) => { family = f && typeof f === 'object' ? f : null; },
    sendNotice,
    /* '' when a message can be sent, else the sentence it is refused with: Codex's words for a conversation started with
       no folder open, which its page says before it sends anything (no-folder.js). */
    sendBlocked: () => String(opts.noFolder || ''),
    /* Whether the conversation was made for a page that waits for its first message (index.js standby()): it has no
       thread and sends nothing, and its window starts a conversation of its own for that message, with the model,
       effort and modes picked here. */
    standsBy: () => opts.standby === true,
    /* Whether its page holds back its first message, as Codex's composer holds a new chat's message until Codex has
       given the requirements and permission profiles of its folder. */
    holdsFirstMessage: () => opts.standby === true && !picksSettled,
    /* For the engine (windows-sandbox.js): whether the first reading of the permission choices is still under way, and a
       Promise that resolves once it has ended. */
    _picksPending: () => !picksSettled,
    _picksRead: () => picksRead,
    /* For the engine (index.js, page-info.js): the effort this conversation runs with, also for a model whose options
       give none. */
    _effort: () => effort,
    /* For the engine's settings part (settings.js setServiceTier): speed `tier` picked for this conversation, given to
       Codex as updateSettings gives it: true once Codex took it, false when the next turn/start carries it. */
    _pickSpeed: (tier) => updateSettings({ serviceTier: tier }),
    /* For the engine: the picks Codex has not taken yet (heldNow). */
    _held: () => heldNow(),
    /* Codex's queue of follow-up messages as the queue event gives it: { items: [{ id, text, attachments?, mine }],
       paused? }, with the time it was paused (pausedAt) where that is known. */
    queued: () => { const ev = queueEvent(); delete ev.type; if (ev.paused && pausedAt) ev.pausedAt = pausedAt; return ev; },
    waiting,
    takeBackWaiting,
    unqueue,
    editQueued,
    steerQueued,
    reorderQueued,
    resumeQueue,
    clearQueue,
    editMessage,
    resumeInterrupted,
    resumeTurn,
    retrySafetyBuffered,
    /* Stops the turns this conversation's sub-agents still run, without stopping its own: Promise, never rejects. */
    stopSubagents: () => stopSubagents().catch((e) => log(`codex stop of ${id}'s sub-agents: ${e.message}`)),
    /* Whether the last turn was stopped, or failed in a way Codex's panel resumes, and no turn has run since. */
    resumable: () => resumable && !turnId && !starting,
    /* The memory switches of Codex's /memories dialog: { useMemories, generateMemories, started }, `started` once a
       turn has run, after which useMemories no longer changes. */
    memories: () => ({ useMemories: memoryState.useMemories, generateMemories: memoryState.generateMemories, started: persisted }),
    setMemories,
    setMemoryMode,
    /* Whether the turns this extension starts on its own wait, while the suggestion of Approve for me stands. */
    holdsAutomaticTurns: () => nudgeOpen,
    /* The suggestion of Approve for me has been answered, or is not to be shown: automatic turns go on, and its row is
       marked withdrawn. */
    dismissNudge: (keep) => { const stood = nudge.dismiss(keep === true); nudgeOpen = false; if (stood) withdrawNudge(); },
    /* For the engine (index.js): starts the review it made this conversation for. */
    _startReview: startReview,
    /* The messages sent here that never reached the app-server, oldest first, as send() was given them: [{ text,
       extra }]. A host that hands over leaves their send() calls unanswered, for whoever sends the messages again
       (src/delivery-receipt.js). */
    unsent: () => [...unwritten.values()].map((u) => ({ text: String(u.text == null ? '' : u.text), extra: u.extra })),
    /* For the engine's checkpoint (index.js, checkpoint.js): what it keeps of this conversation, and whether what a
       command printed is held for an event still to come (live-output.js). */
    _durable: () => durable(),
    _holdsOutput: () => liveOutput.holding,
    /*
     * For the engine (index.js suspend()): the conversation host hands over and the next one takes over the app-server.
     * Nothing more of the conversation is passed to listeners or written to Codex here, and Codex is not told to let it
     * go; each send() whose message reached the app-server ends now with null, the turn that takes it going on where no
     * one here hears, and one whose message never did stays unanswered, for whoever sends it again (unsent()).
     */
    _letGo() {
      if (disposed) return;
      disposed = true;
      letGone = true;
      if (lookTimer) { clearTimeout(lookTimer); lookTimer = null; }
      for (const p of pending.values()) if (p.timer) { clearTimeout(p.timer); p.timer = null; }
      liveOutput.clear();
      listeners.clear();
      for (const tok of [...sends]) {
        if (tok.clientId && unwritten.has(tok.clientId)) continue;
        sends.delete(tok);
        tok.resolve(null);
      }
    },
    _letGone: () => letGone,
    /*
     * For the engine (index.js adopt()): takes the conversation on from `t`, its part of the checkpoint an earlier
     * conversation host kept (durable()), in the app-server that host left, whose output the engine reads again from
     * `t.turnFrom` (replayTo: how far that host had read it, in bytes). Its settings are those of `t.now`, its state
     * that of `t.base`. Returns the requests still open that came before the lines read again: the engine asks them
     * again here quietly (restoreAsk()), their events being in the conversation's record already.
     */
    _takeOver(t, { replayTo = 0 } = {}) {
      const n = (t && t.now) || {};
      const b = (t && t.base) || {};
      const fill = (set, list) => { set.clear(); for (const x of Array.isArray(list) ? list : []) if (x !== null && x !== undefined) set.add(String(x)); };
      persisted = n.persisted !== false;
      if (typeof n.model === 'string') model = n.model;
      if (typeof n.effort === 'string') effort = n.effort;
      if (n.policy && typeof n.policy === 'object' && n.policy.approvalPolicy) policy = { ...n.policy };
      mode = n.mode !== undefined ? n.mode : modeOf(policy);
      collab = n.collab === 'plan' ? 'plan' : 'default';
      leftPlan = n.leftPlan === true;
      turnSettings = n.turnSettings && typeof n.turnSettings === 'object' ? { ...n.turnSettings } : null;
      sandboxLeft = n.sandboxLeft === true;
      windowSent = Number(n.windowSent) > 0 ? Number(n.windowSent) : windowSent;
      settingsKept = n.settingsKept !== false && opts.standby !== true;
      codexQueue = n.codexQueue !== false;
      terminals = n.terminals !== false;
      if (n.memories && typeof n.memories === 'object') Object.assign(memoryState, n.memories);
      nudgeOpen = n.nudgeOpen === true;
      nudge.restore(n.nudge);
      if (typeof n.channel === 'string' && n.channel) channel = n.channel;
      if (typeof b.title === 'string' && b.title) title = b.title;
      lastUserAt = posMs(b.lastUserAt);
      lastReplyAt = posMs(b.lastReplyAt);
      replyBefore = posMs(b.replyBefore);
      resumable = b.resumable === true;
      asksOpen = b.asksOpen === true;
      asksAsked = b.asksAsked === true;
      queuePaused = b.queuePaused === true;
      pausedAt = queuePaused ? posMs(b.pausedAt) : 0;
      /* Codex's queue kept running on its own: nothing here restarts it. */
      queueRestarted = true;
      historyRead = true;
      firstNamed = b.firstNamed === true;
      fill(echoed, b.echoed); fill(recorded, b.recorded); fill(dequeued, b.dequeued); fill(ended, b.ended); fill(gone, b.gone); fill(cleaned, b.cleaned);
      turnsBegun = Number(b.turnsBegun) > 0 ? Number(b.turnsBegun) : 0;
      compactionsAsked = Number(b.compactionsAsked) > 0 ? Number(b.compactionsAsked) : 0;
      noticeText = typeof b.noticeText === 'string' ? b.noticeText : null;
      children.clear();
      for (const [k, v] of Array.isArray(b.children) ? b.children : []) if (k) children.set(String(k), String(v || ''));
      childRunning.clear();
      for (const [k, v] of Array.isArray(b.childRunning) ? b.childRunning : []) if (k) childRunning.set(String(k), String(v || ''));
      left.clear();
      for (const c of Array.isArray(b.left) ? b.left : []) if (c && c.id) left.set(String(c.id), { ...c });
      mine.clear();
      for (const c of Array.isArray(b.mine) ? b.mine : []) if (c) mine.set(String(c), { resolve: () => {} });
      modelBefore = typeof b.modelBefore === 'string' && b.modelBefore ? b.modelBefore : null;
      if (typeof b.commandsSaid === 'string') commandsSaid = b.commandsSaid;
      completed = b.completed && typeof b.completed === 'object' ? { ...b.completed } : null;
      mapper.restore(b.mapper);
      skipBefore = Number(t && t.turnFrom) || 0;
      replaying = skipBefore < Number(replayTo || 0);
      asks.clear();
      const early = [];
      for (const a of Array.isArray(t && t.asks) ? t.asks : []) {
        if (!a || a.rpcId === undefined || a.rpcId === null) continue;
        asks.set(String(a.rpcId), { ...a });
        if (!a.settled && !a.quiet && a.params && typeof a.params === 'object' && Number(a.at) < skipBefore) early.push({ ...a });
      }
      /* The requests that start or join a turn, whose answers are read again or still to come: the engine waits for
         each (reqAnswered()). Those that start a turn count as on their way until then. */
      reqs.clear();
      const waits = [];
      for (const r of Array.isArray(t && t.reqs) ? t.reqs : []) {
        if (!r || !(Number(r.id) > 0) || typeof r.method !== 'string') continue;
        const x = { id: Number(r.id), method: r.method, clientId: String(r.clientId || ''), answeredAt: null };
        reqs.set(x.id, x);
        if (x.method === 'turn/start') { starting++; asking++; } else if (x.method === 'thread/compact/start') asking++;
        /* A message the earlier host put into Codex's queue is one this conversation queued, as enqueue() has it from
           before its request is written: one queued while the running turn ran is not in the state that turn began
           with. */
        else if (x.method === 'thread/queue/add' && x.clientId && !mine.has(x.clientId)) mine.set(x.clientId, { resolve: () => {} });
        waits.push({ ...x });
      }
      /* The running turn counts as running from now, since the host asks before it reads anything; it is told again
         from its first event as the output is read again, and counts as asked for if the earlier host found it so. */
      const turn = t && t.turn && t.turn.turnId ? t.turn : null;
      if (turn) {
        runTurn = { turnId: String(turn.turnId), from: skipBefore, asked: turn.asked !== false, notice: noticeText };
        base = b;
        forcedAsk = { turnId: runTurn.turnId, asked: runTurn.asked };
        turnId = runTurn.turnId;
        turnStatus = 'working';
      }
      return { early, reqs: waits };
    },
    /*
     * For the engine: the answer to request `r` (takeOver()'s reqs) has come, whether read again or new: `ok` and
     * `value` (its result, or its error), `at` the byte its line starts at, `old` whether the earlier host read it.
     * What followed it then follows it now: a turn/start's answer names its turn, a turn/steer's says Codex took the
     * message into the turn. When Codex refuses a message in an answer the earlier host did not read, a toast says so:
     * the send() that would have reported it went with the earlier host.
     */
    _reqAnswered(r, { ok, value, at = 0, old = false } = {}) {
      if (disposed) return;
      const known = reqs.get(Number(r.id));
      if (known) known.answeredAt = at;
      const lost = () => emit({ type: 'toast', level: 'warning', at: now(), text: 'A message sent as the background process handed over was not taken by Codex. Send it again.' });
      if (r.method === 'turn/start') {
        starting = Math.max(0, starting - 1);
        if (ok) {
          persisted = true;
          const started = value && value.turn && value.turn.id ? String(value.turn.id) : '';
          answered(started);
          if (started && !turnId && !ended.has(started)) { turnId = started; turnStatus = 'working'; answeredTurn = started; }
        } else {
          answered('');
          emit({ type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(value) });
        }
      } else if (r.method === 'turn/steer') {
        if (ok) emit({ type: 'userMessageTaken', clientId: r.clientId });
        else if (!old) lost();
      } else if (r.method === 'thread/queue/add') {
        if (ok) refreshQueue();
        else { mine.delete(r.clientId); if (!old) lost(); }
      } else if (r.method === 'thread/compact/start' && !ok) {
        answered('');
        compactionsAsked = Math.max(0, compactionsAsked - 1);
        emit({ type: 'compaction', status: 'failed', error: String((value && value.message) || value || '') });
      }
      if (known && (!runTurn || at < runTurn.from)) reqs.delete(known.id);
      saveSoon();
    },
    /*
     * For the engine: one of the requests takeOver() returned in `reqs` still has no answer RECOVER_MS after the
     * output was read on: the earlier host may have gone before it was written. A turn/start whose message Codex's
     * record does not hold ends with an error, the message not sent; one it holds goes on waiting for its turn. Others
     * are forgotten, a message for Codex's queue as no longer queued from here.
     */
    async _reqUnanswered(r) {
      const known = reqs.get(Number(r.id));
      if (disposed || !known || known.answeredAt !== null) return;
      if (r.method === 'thread/queue/add' && r.clientId) mine.delete(String(r.clientId));
      if (r.method !== 'turn/start') { reqs.delete(known.id); return; }
      const holds = r.clientId ? await recordHolds(server, r.clientId) : null;
      if (disposed || known.answeredAt !== null || !reqs.has(known.id) || holds === true) return;
      reqs.delete(known.id);
      starting = Math.max(0, starting - 1);
      answered('');
      log(`codex ${id}: a turn/start an earlier host sent got no answer, and ${holds === false ? 'Codex has no record of its message' : 'whether Codex has its message is not known'}`);
      emit({ type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'unavailable', message: holds === false
        ? 'The background process stopped before this message reached Codex. Send it again.' : 'The background process stopped as this message went to Codex, and whether Codex has it is not known.' },
        ...(holds === false ? {} : { unsure: true }) });
      saveSoon();
    },
    /*
     * For the engine: the start of the turn this conversation runs is no longer kept with the app-server's output
     * (`at`, the first byte still kept): the turn is told from Codex's record of it instead, as far as it has gone,
     * the requests still open in it asked again, and the output is read on from `replayTo`, where the earlier host
     * read it to.
     */
    async _tellFromRecord({ replayTo = 0 } = {}) {
      skipBefore = Math.max(skipBefore, Number(replayTo) || 0);
      replaying = false;
      const tid = runTurn ? runTurn.turnId : turnId;
      let turn = null;
      try {
        const r = await server.request('thread/turns/list', { threadId: id, limit: 1, sortDirection: 'desc', itemsView: 'full' });
        turn = r && Array.isArray(r.data) ? r.data.find((x) => x && String(x.id || '') === tid) || null : null;
      } catch (e) { log(`codex thread/turns/list of ${id}: ${e.message}`); }
      if (disposed) return [];
      const events = turn ? historyEvents({ ...thread, turns: [{ ...turn, status: 'inProgress', completedAt: null }] }).filter((ev) => ev.type !== 'turnEnd') : [];
      if (!events.some((ev) => ev.type === 'turnStart')) emit({ type: 'turnStart', turnId: tid, at: now(), ...(model ? { modelId: `codex/${model}` } : {}) });
      for (const ev of events) emit(ev);
      emit({ type: 'toast', level: 'info', at: now(), text: 'The start of this turn was read back from Codex\'s record, as the background process that ran it had handed over: what streamed before may show differently.' });
      return [...asks.values()].filter((a) => !a.settled && !a.quiet && a.params && typeof a.params === 'object').map((a) => ({ ...a }));
    },
    /* For the engine: asks request `a` again and shows it again, for a request whose line is not read again. */
    _askAgain: (a) => onServerRequest(a.method, a.params, a.rpcId, a.from && a.from.childId ? a.from : null, { askedAt: a.askedAt, at: Number(a.at) }),
    /* For the engine: asks request `a` again as it was asked of the host before (takeOver()), without telling it
       again: a Promise of its answer, which the engine writes to Codex. */
    _restoreAsk: (a) => onServerRequest(a.method, a.params, a.rpcId, a.from && a.from.childId ? a.from : null, { silent: true, askedAt: a.askedAt, at: Number(a.at) }),
    /* For the engine: the byte before which the lines of the app-server's output were an earlier host's, 0 for none. */
    _skipBefore: () => skipBefore,
    /* For the engine: the output has been read again up to where the earlier host read it, and goes on as it comes. */
    _caughtUp() { replaying = false; },
    _replaying: () => replaying,
    /* For the engine: reads Codex's queue of the conversation again, as after it was taken on. */
    _refreshQueue: () => refreshQueue(),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (lookTimer) { clearTimeout(lookTimer); lookTimer = null; }
      settleAll('cancel');
      liveOutput.clear();
      /* The messages waiting for their turn, in Codex's queue or this conversation's own, were not taken: each send()
         resolves with null. */
      for (const [c, entry] of [...mine]) { mine.delete(c); entry.resolve(null); }
      for (const q of queued.splice(0)) q.resolve(null);
      unwritten.clear();
      listeners.clear();
      if (typeof opts.onDispose === 'function') opts.onDispose(id);
    },
    /* Used by the engine (src/engines/codex/index.js) to pass in this thread's app-server messages. */
    _onNotification: onNotification,
    /* For the engine (index.js): the app-server exited while no turn ran here; the requests a sub-agent left waiting
       past the parent's turn have no one left to take their answers. */
    _serverGone() { settleAll('cancel'); childRunning.clear(); },
    /* What another part of the engine knows of questions in a reply before the history is read, as a listing that
       found them waiting (src/engines/codex/reply-questions.js); a turn under way keeps its own. */
    _noteAsks: (v) => { if (!turnId && !starting) asksOpen = !!v; },
    get _channel() { return channel; },
    /* For the engine (index.js): the window's channels changed, and `name` is the channel the conversation reads as now.
       The options say again which channels there are, so that its pages draw the channel button as the list now
       stands: there with two channels or more, gone with one. `relist`: that channel now starts Codex otherwise, so
       that its models are read again; that, or another channel than before, has its pages list them again. */
    _channelsChanged: (name, relist = false) => {
      if (disposed) return;
      const was = channel;
      if (name) channel = String(name);
      emit({ type: 'options', options: options() });
      if (relist === true || channel !== was) emit({ type: 'modelsChanged' });
    },
    /* For the engine: the app-server the conversation is loaded in takes no new turn (relaunching). */
    _relaunch: () => {
      if (disposed || typeof opts.relaunch !== 'function') return;
      relaunching = true;
      relaunchNow();
    },
    /* For the engine: whether something of the conversation's own runs on its app-server (runsHere). */
    _runsHere: () => runsHere(),
    /* For the engine's pending list (pending.js): the sub-agents that run now, as their events said, [{ id, title }]; and
       one Codex says no longer runs, which its events did not say. */
    _subagentsRunning: () => [...childRunning].map(([childId, t]) => ({ id: childId, title: t })),
    _subagentEnded: (childId) => { if (childRunning.delete(String(childId || '')) && relaunching) relaunchNow(); },
    /* The model_context_window given to Codex when it last loaded the thread (0 for none), which the engine sets again
       when it loads it on another app-server. */
    get _windowSent() { return windowSent; },
    _noteWindowSent: (v) => { windowSent = Number(v) > 0 ? Number(v) : 0; },
    /* The folder the conversation goes on in once its own is gone (src/engines/codex/missing-cwd.js). */
    _noteCwd: (v) => { if (v) thread.cwd = String(v); },
    get _server() { return server; },
    /* The model provider the thread runs on, as Codex last named it ('' when it has not), for the account's part, which
       reads a provider's own usage for it (account.js). */
    get _modelProvider() { return String((thread && thread.modelProvider) || ''); },
    _onServerRequest: onServerRequest,
    /* The title of `threadId` when it is a sub-agent this conversation started, else undefined. */
    _childTitle: (threadId) => children.get(String(threadId || '')),
  };
}

module.exports = { createConversation, MODES, MODE_SETTINGS, CUSTOM, modeOf, modelIdOf, scriptOf, pidOfCommand, markNotices, markAsks, NOTICE_HEAD,
  isUpgrade, editedInput, clientTimeText, TIME_CONTEXT_KEY, resumableOf };
