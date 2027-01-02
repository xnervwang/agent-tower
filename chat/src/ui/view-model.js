// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns a conversation's AgentEvents (src/contracts.js), and the records of a saved session, into what the chat page
 * draws. Pure: no vscode, no clock. Events without a time of their own (text, reasoning, permission, retry) take the
 * `now` the caller passes.
 *
 * Items are never removed or reordered: they are appended, or replaced in place by a new object when a change touches
 * them, so changedItems() finds what to post to the page by identity. Item `i<n>` sits at index n-1. reduceAll() and
 * fromRecords() build one list in place for the whole batch, and the state they return holds it; the state passed in
 * keeps its own.
 *
 * The reducer also takes these actions of the panel:
 *   { type: 'ui.agent', engine }  the conversation's agent ('opencode', the default, 'claude' or 'codex'), which names
 *                     it in the line on a turn it started by itself
 *   { type: 'ui.model', model }   the model now in use (ModelInfo, or { id, contextWindow } when not in the list)
 *   { type: 'ui.queued', text, images?, documents?, selections?, attachments? }   a message sent while a turn runs (the counts
 *                     say what went with one without text, `attachments` what went with it as sentAttachments() names
 *                     it); it leaves the queue when its userMessage arrives, or when the user stops the
 *                     turn of an agent that then drops it (DROPS_QUEUE_ON_STOP). A Codex conversation keeps none:
 *                     Codex's own queue comes in `queue` events, { items: [{ id, text, attachments?, mine }], paused? },
 *                     which head().agentQueue carries as { items, paused } (paused true after the user interrupted),
 *                     or null while it is empty
 *   { type: 'ui.sending', text }   a message sent while a Claude Code conversation is idle, or a Codex conversation's
 *                     first, shown at once as a user row
 *                     with `sending` true, which the userMessage that brings it back takes the place of; the row of
 *                     one the turn ends without giving back stays, as it was sent
 *   { type: 'ui.unsent', text }   that message did not go after all (the page puts its words back in the box)
 *   { type: 'ui.reviewed', requestId, after }   request `requestId` was allowed with some of its diff's changes
 *                     rejected (chat-panel.js): the request and its call's row show the change `after` makes, the
 *                     call marked `reviewed: true`
 *   { type: 'ui.heldActions', messageIds, sendNow?, sendOne? }   at each `queue` event that names `messageIds`, the
 *                     held messages the conversation can now take back (takeBack()), whether sendNow() (Send all now)
 *                     works now, and whether sendOne() (Send now on one of them alone) does; head().heldActions carries
 *                     them as { ids, sendNow }, with sendOne: true where it works, or null while none can be
 *
 * Why the messages the agent holds cannot be written to the program yet (a sendWait event, src/engines/contract.js):
 * head().sendWait is { reason: 'stale' | 'elsewhere' | 'left', waitsFor, canSwitch, where }, with `openHere: true` once an
 * 'elsewhere' one offers Open here anyway, until one with no reason clears it; the page draws it as a line over the held
 * rows.
 *
 * A message sent while a turn runs that the agent holds for a turn to take up (a userMessage with `held` and its
 * `messageId`, src/contracts.js) is no item: head().held lists them in the order sent, [{ messageId, text, typed, at,
 * attachments?, supervisor?, sender? }], `typed` false for a supervisor's or another conversation's message, and the
 * page draws them after the log's last row. Each takes the place of the page's own copy of it (ui.queued). The
 * userMessage that gives the message again without `held`, once a turn takes it up, adds its user item at the end of
 * the log, where its held row was drawn, and the row goes; a userMessageWithdrawn takes the row away. Any other
 * userMessage with the `messageId` of a user item already shown (not Codex's) takes that item's place. A Codex user
 * item keeps the `clientId` its message went under, and the userMessageRecorded that names it gives the item its
 * `messageId`, Codex's record of the message.
 *
 * A subagent's progress is drawn on the tool card of the call that started it (`child` of that item), or on a card
 * of its own (kind 'subagent') when no such call is known. Only its last CHILD_ENTRIES steps are kept. A question
 * item carries `fields` from formFields(), which the page draws as a form; formContent() turns the filled-in form back
 * into the answer's content. A question from a `question` tool call takes that call's `toolId`, `summary` and, once the
 * call ends, its `doneAt`; the page draws the question in the call's place. A call that starts a subagent carries its
 * `prompt`.
 *
 * head().contextBreakdown is the context in use by kind of token, a line for each kind with a count ('' when the latest
 * counts are not those of the call that left the context, such as a whole turn's): from the usage event that gave the
 * context its size.
 *
 * A `dialog` event, a question of Claude Code's that no tool asks (auto mode's Continue / Stop), is a `dialog` item
 * { requestId, dialogKind, title, paragraphs, helpUrl?, choices: [{ id, label, declines? }], decision }, open until its
 * dialogSettled names the choice taken ('withdrawn' when the program took it back); while open the conversation waits on
 * it as on a permission request. An `autoModeBlock` event { toolId, reason } gives the call's row `autoBlock`, the reason
 * auto mode's classifier refused it.
 *
 * The reducer also takes a `context` event, the agent's own account of what fills the context, of which the AgentEvent
 * types of src/engines/contract.js list only the one an engine sends (the Claude engine's after a switch of model, and
 * the OpenCode engine's of where OpenCode compacts):
 *   { type: 'context', used?, window?, modelWindow?, autoCompactAt?, categories?: [{ label, tokens, free? }], parts?: [{ label,
 *     tokens, count?, since? }], memoryFiles?: [{ path, tokens }], agents?: [{ name, tokens }] }
 * `used` and `window` are the agent's count of the context in use and of the window, `modelWindow`, where the agent
 * counts in a window lower than the model's to compact sooner, the model's own window, 0 when it does not say it (the
 * share under a reply is of the model's window, shareWindow), `autoCompactAt` the count at which
 * the agent compacts on its own, `categories` what fills the window by kind (`free: true` marks the space left), `parts`
 * what is counted in one of those already (the work plan's injections, `count` of them since the start or the last
 * compaction, `since` 'start', 'compaction' or a phrase), drawn apart,
 * `memoryFiles` the instruction files it read and `agents` the custom agents it describes to the model, with their sizes
 * in tokens. Claude Code gives all of these in its answer to the get_context_usage control request, which the panel
 * asks for when the box over the context ring opens. Each event replaces the one before, and head().contextDetail carries it
 * ({ used, window, autoCompactAt, categories, parts, memoryFiles, agents, and `model`, the model it counts for, when it
 * names one }, zeros and empty lists for what it left out), or null. A
 * completed compaction leaves only autoCompactAt of it, and a change of model none: the rest tells of the context before.
 * The Claude engine gives one that counts nothing when its program switches model, { window, autoCompactAt, model,
 * modelId } (src/engines/claude/conversation.js readWindow()), `modelId` being the model picked as ui.model names it.
 * The OpenCode engine gives one that counts nothing too, { window, autoCompactAt, modelId }, once it has worked out
 * where OpenCode compacts the conversation on that model (src/opencode/compaction-point.js).
 * Such an account leaves one that counts in the same window and compacts at the same point as it is, since what that
 * one counted still holds; and a ui.model of the model it names keeps it, whichever of the two comes first.
 *
 * head() also gives what an agent says with its usage events beyond those counts, as Codex does, each from the latest
 * event that has it and null (compactSource '') until one has: `compactAt`, the context in tokens at which the agent
 * compacts the conversation on its own, and `compactSource`, what sets that point ('window' for the model's window,
 * 'limit' for a limit in the agent's settings); `reasoning`, the part of the last call's output spent reasoning;
 * `totals`, the conversation's tokens so far ({ input, cacheRead, cacheWrite, output, reasoning, total }); and
 * `lastCall`, the counts of the call that event came with ({ input, cacheRead, cacheWrite, output }).
 *
 * What still runs in the background goes to the page in head().background, each with the item it is drawn on:
 * subagents not done yet, and shell commands the agent moved to the background (`background` events).
 * head().runningInTurn is how many commands the running turn runs now, as the latest `runningInTurn` event counted them,
 * while that is more than 0: the background pill adds it to its terminals. It goes when the turn ends or another starts.
 *
 * A tool item may also carry `change` (changeOf: the rows of what an edit, write or patch changes, replaced by the whole
 * file's change once a permission request brings it; a permission item carries the same, or its call's change when the
 * request brings no texts or only the strings the call already has), `todos` (todowrite's list), `file` (the file it reads or
 * writes, which the page links once the extension has found it), `description` (what a shell call says its command
 * does, which also names its row) and `permissionItem` (the permission request it waits on, while that request is
 * open; the request's `toolItem` names the call back). A permission item's `request` is the event's, with the call's
 * `description` when the request brings none of its own; what answering it with allowSession grants (`allowRules`,
 * `allowDirectories`, `allowMode`, which the page names on that button) comes through as the engine sent it.
 *
 * A message that a supervisor conversation sent for the user starts with a line naming the supervisor by its key
 * (supervisorOf, by ../src/supervisor-line.js): a Claude Code session id, or `<sourceId>:<sessionId>` for a Codex
 * or OpenCode supervisor. The model reads that line. A user item for such a message carries
 * `supervisor: { sourceId, sessionId, title }`, with the words after the line as its `text`; its entry in the queue
 * carries the same.
 *
 * A message another conversation sent through Agent Tower starts with the whole line that ../src/message-line.js
 * parses; it is not the user's. Its user item and its entry in the queue carry `sender: { sourceId, sessionId,
 * title }`, with the words after the line as `text`. A message another Claude Code session sent with Claude Code's own
 * SendMessage tool comes in an envelope (crossSessionOf) and is drawn the same way, with `sourceId` 'claude-code', the
 * name the envelope gives as `title` and an empty `sessionId`, since the envelope names no conversation that could be
 * opened; `text` is what the envelope holds. When the Claude engine names the sending session (`fromSession`), that is
 * the `sessionId`, and `nameOnly` says the title is only Claude Code's name for it. A hand-off a conversation passed to
 * its supervisor (handoffOf) is drawn the same way, as what that conversation wrote, its sender carrying `handoff`. So
 * is what a subagent of this conversation said, its report or what it sent while it ran (origin 'subagent-report' or
 * 'subagent-message', without the <agent-message> envelope, or a task's end that brings a result), its sender
 * { kind: 'subagent', title, toolId? } naming the call that started it where that is known (the engine's `agentId`), and what a `claude --bg` session handed back in a notice of Agent Tower's (jobResults), its
 * sender { kind: 'job', title, job }; neither names a conversation. head().byMessage is true while the latest turn has
 * such a message or a supervisor's notice or hand-off (src/notices.js) and nothing the user typed; the page then plays no
 * chime when the turn ends, except a Codex conversation's turn that only a notice began (head().byNotice). A subagent's
 * report is not such a message. A turn the agent started by itself after background work or a subagent's report carries
 * on what it was asked to do, so it ends with a chime for every agent; one a scheduled prompt, another conversation's
 * message or what a subagent sent while it ran started (turnStart's `origin`, QUIET_ORIGINS) does not. head().quietEnd is true
 * once the latest turn answered with quiet replies only (QUIET), which the page hides and does not chime for. A message
 * that comes before its turnStart, as Codex sends it, belongs to the turn that starts next, and a turn it starts gets no
 * line saying the agent started it.
 *
 * Claude Code tells the model of a background task that ended in a message that starts <task-notification>; it becomes
 * an info notice with the task's summary (`unsolicited: true`, like the line on a turn the agent started by itself, and
 * `origin` 'task-notification'), after the subagent's message when its notice has a result (`<result>`) on a page of
 * another agent's, and leaves whose turn it is as it was: Claude Code's panel draws a notice as its summary's line alone.
 * One the engine marks `noLine` becomes neither, and only hides the line of the turn it began.
 * A message the engine marks `synthetic` with an `origin` is drawn as what it is (originMessage):
 * a background task's end as that line, a subagent's report as the subagent's message, a scheduled prompt as a user
 * item with `wakeup` and what fired it, and another conversation's message as a message from it. Whichever follows the turn's own line
 * takes its place. The page puts the time in front of a notice that has an `origin`.
 *
 * The replay of a long transcript holds only its latest turns and begins with { type: 'earlierHistory', before }: the
 * state keeps it as `earlier` ({ before }), and head().earlier is true while it has one, for the page's older
 * messages. Only an earlierHistory event that comes before any item counts; the panel builds the view again from the
 * turns before `before` followed by the events it had (src/host/history.js withEarlier).
 *
 * Two kinds of synthetic message are drawn rather than dropped, each as an `aside` item { label, text } that the page
 * folds to one line: a hook's feedback that makes the agent carry on (`hook: true`), and a notice Agent Tower sent the
 * agent about work the conversation left running (NOTICE_HEAD), past what it tells of a `claude --bg` session's result.
 * Neither is the user's, so neither changes whose turn it is or leaves the queue. A notice, from Agent Tower or from a
 * supervisor's extension, and a task's end carry `system: true` and `raw`, the message as it came: they are the
 * program's, and the page draws them apart from anyone's message, opening to `raw`. A message a wake-up sent (WAKEUP_LINE, chat/src/timer-line.js) is a user item with `wakeup: true` and
 * the prompt as its text, and one a scheduled task sent is too, with `scheduled`, the task's name ('' when its line names
 * none); the turn either starts is not the user's: it ends without a chime, as one another conversation
 * started does, unless the user also wrote in it. Claude Code's scheduled prompt is a user item with `wakeup: true` too,
 * and `fired`, the panel's words for what fired it; its turn is not the user's either.
 *
 * An `other` event, something of the agent's own that no event type carries, is an `other` item: `otherKind` is the
 * agent's name for it, `title` its line, `text` and `detail` (as JSON) what opening it shows, and `state` 'running',
 * 'done' or 'error' as on a tool item. A later event with the same `id` replaces the item in place. A whole turn's diff
 * (Codex's turn/diff/updated) also carries the `change` an edit row draws. A permission request may carry `choices`,
 * the answers the agent offers beyond the common three, in its order; the settled item keeps the `choice` taken.
 *
 * A text item carries `phase` when the agent says which part of its reply the text is (Codex's 'commentary' for its
 * narration between tool calls, 'final_answer' for the answer), and texts of two phases are two items. A command the
 * agent left running (a `background` event) keeps its row running until it ends, also when a replay ended its turn first.
 * Once the event that ends it says how (`outcome`: 'completed', 'failed' or 'stopped'), its row's item carries that as
 * `backgroundOutcome`, live and in a replay alike, until an event says the command runs again; an end that does not
 * say keeps what an earlier end said.
 */
const messageLine = require('../../../src/message-line');
const supervisorLine = require('../../../src/supervisor-line');
const { isNotice, noticeParts, splitEnd } = require('../notices');
const timerLine = require('../timer-line');
const claudeToolNames = require('../../media/claude-tool-names');
const engineRegistry = require('../../../src/engines/registry');

const MAX_SHOWN = 20000;
/* The first line of a running call's output once its start was cut (case 'toolOutput'), as Codex's page writes it. */
const OUTPUT_CUT = '[output truncated]\n';
/* How many parts of a failed shell call's result written for the model alone a call keeps (forClaudeParts). */
const FOR_CLAUDE_KEPT = 20;
/* OpenCode's tools that start a subagent. */
const SUBAGENT_CALLS = new Set(['task', 'subagent']);
/* The calls that start a subagent and name its task in their `description`: Claude Code's Agent (Task before it),
   OpenCode's task. */
const SUBAGENT_NAMED = new Set(['Agent', 'Task', 'task']);
/* How a command that ran in the background ended, as a `background` event with status 'done' may say (`outcome`). */
const BACKGROUND_OUTCOMES = new Set(['completed', 'failed', 'stopped']);
const CHILD_ENTRIES = 60;
const CHILD_TEXT = 4000;
/* The agents with a chat page of their own (src/engines/registry.js page): the agent a page's state names is one of them. */
const ENGINES = engineRegistry.PAGE_ENGINES;
/* Shown on a turn the agent starts by itself (an `unsolicited` turnStart). OpenCode starts one after a background task
   finishes, or when a background subagent asks for permission; Claude Code after a background task it waited for has
   finished, or for a scheduled prompt. Codex starts one to keep working on the conversation's goal, which its panel
   draws with no line of its own. Antigravity's engine starts none; should agy begin one, the line does not guess why. */
const OWN_TURN_NOTES = Object.freeze({
  opencode: 'OpenCode started this turn on its own, for a background subagent or command.',
  claude: 'Claude Code started this turn on its own, for a background task or a scheduled prompt.',
  codex: '',
  antigravity: 'Antigravity started this turn on its own.',
});
/* How a notice Agent Tower sends a Codex conversation begins (src/engines/codex/conversation.js NOTICE_HEAD). */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
/* The first line of a message a wake-up or a scheduled task sends (chat/src/timer-line.js). */
const WAKEUP_LINE = timerLine.TIMER_LINE;
/* Codex's name for the event that brings a whole turn's diff. */
const TURN_DIFF = 'turn/diff/updated';
const AGENT_NAMES = Object.freeze(Object.fromEntries(ENGINES.map((id) => [id, engineRegistry.labelOf(id)])));
/* The same line when the turnStart names what began the turn (`origin`). The message that follows it in the turn says
   which task, subagent or prompt it was, and takes the line's place (originNotice). */
const ORIGIN_NOTES = Object.freeze({
  'task-notification': (agent) => `${agent} started this turn on its own: a background task finished.`,
  'subagent-report': (agent) => `${agent} started this turn on its own: a subagent handed back its report.`,
  'subagent-message': (agent) => `${agent} started this turn on its own, for a message from one of its subagents.`,
  peer: (agent) => `${agent} started this turn on its own, for a message from another conversation.`,
  scheduled: (agent) => `${agent} started this turn on its own, for a scheduled prompt.`,
  event: (agent) => `${agent} started this turn on its own, for an event from outside the conversation.`,
});
/* The origins of a turn the agent began that end without a chime: a scheduled prompt, another conversation's message,
   what a subagent sent while it ran, an event from outside the conversation (a channel's message, a timer or a check-in
   Claude Code tells the model of) and a notice Agent Tower sent ('notice', NOTICE_HEAD), whose turn has no line of its
   own: the notice's folded row says what began it. One a background task's end or a subagent's report began chimes. */
const QUIET_ORIGINS = Object.freeze(['scheduled', 'peer', 'subagent-message', 'event', 'notice']);
const ownTurnNote = (engine, origin) => (ORIGIN_NOTES[origin] ? ORIGIN_NOTES[origin](AGENT_NAMES[engine] || AGENT_NAMES.opencode)
  : Object.prototype.hasOwnProperty.call(OWN_TURN_NOTES, engine) ? OWN_TURN_NOTES[engine] : OWN_TURN_NOTES.opencode);
/* What fired a scheduled prompt, by its `wakeup`, in the Claude Code panel's words: the wake-up a ScheduleWakeup call
   set ('loop_wakeup'), or a task a CronCreate call scheduled ('schedule_wakeup', and 'cron' in a replay that names the
   task but not what fired it). */
const WAKEUPS = Object.freeze({ loop_wakeup: 'Loop woke up', schedule_wakeup: 'Scheduled task started', cron: 'Scheduled task started' });
const WAKEUP_ANY = 'Scheduled prompt started';
/* The agents that drop the messages queued behind a turn the user stops. OpenCode does; Claude Code keeps those it was
   sent and runs them after the stop; Codex keeps them in its own queue, paused until the user resumes it, and gives
   each one's userMessage when its turn starts. */
const DROPS_QUEUE_ON_STOP = new Set(['opencode']);
/* The engines whose programs speak ACP (src/engines/registry.js acp): a call of theirs the user denied ends failed. */
const ACP_ENGINES = new Set(engineRegistry.ids((d) => d.acp));
/* The geographies of Bedrock's cross-Region model ids, with the names OpenCode's model list uses. */
const REGIONS = { us: 'US', eu: 'EU', apac: 'APAC', jp: 'JP', au: 'AU', in: 'India', ca: 'Canada', 'us-gov': 'GovCloud', global: 'Global' };
const REGION_PREFIX = /^(us-gov|us|eu|apac|jp|au|in|ca|global)\./;

function initialState() {
  return {
    seq: 0,
    items: [],
    status: 'idle',
    turn: null,
    title: '',
    model: null,
    contextUsed: 0,
    costUsd: 0,
    costKnown: false,
    pending: {},
    diffs: {},
    diffOrder: [],
    queued: [],
    qseq: 0,
    /* The rows of messages sent from the page that the agent has not given back yet (ui.sending): [{ id, text }]. */
    sending: [],
    agentQueue: null,
    /* The messages the agent holds for a turn to take up (userMessage `held`), and what can be done to them. */
    held: [],
    heldActions: null,
    sendWait: null,
    retry: null,
    lastAt: 0,
    compaction: null,
    children: {},
    background: {},
    turnBy: '',
    engine: 'opencode',
    loose: null,
    usage: null,
    earlier: null,
    contextDetail: null,
    others: {},
    meter: null,
    achieved: null,
    /* The program quit while the latest turn ran (exitOf): { at, turn, by, details, open?, end?, failed?, output? }, until the next message. */
    exited: null,
  };
}

/* ---------- a supervisor's messages ---------- */

/* { sourceId, sessionId, key, title, body } when the first line of `text` is the line Agent Tower puts before a
   message a supervisor sends for the user, `body` being the words after that line; else null. Conversations saved by
   older builds say "steward" instead, and a Claude Code supervisor's key is its bare session id. */
function supervisorOf(text) {
  const t = typeof text === 'string' ? text : String(text || '');
  const m = supervisorLine.senderOf(t);
  if (!m) return null;
  return { sourceId: m.sourceId, sessionId: m.sessionId, key: m.key, title: m.title.replace(/\s+/g, ' ').trim().slice(0, 200), body: supervisorLine.bodyOf(t) };
}

/* A message another Claude Code session sent with Claude Code's SendMessage tool, as Claude Code puts it in the
   conversation: an envelope naming the sender, after a line saying what it is, and Claude Code's own words for the model
   after the envelope. Only the words inside the envelope are the message. */
const CROSS_SESSION = /^\s*(?:Another Claude session sent a message:[ \t]*\r?\n)?<cross-session-message\b([^>]*)>\r?\n?([\s\S]*?)\r?\n?<\/cross-session-message>/;
const ENTITIES = Object.freeze({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' });
function attrOf(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? m[1].replace(/&(quot|apos|lt|gt|amp);/g, (_, e) => ENTITIES[e]) : '';
}

/* { sourceId: 'claude-code', sessionId: '', title, body } for such a message, `title` being the name the envelope
   gives the sender ('' without one). The envelope names no conversation that Agent Tower could open. */
function crossSessionOf(text) {
  const m = CROSS_SESSION.exec(typeof text === 'string' ? text : '');
  if (!m) return null;
  return { sourceId: 'claude-code', sessionId: '', title: attrOf(m[1], 'from-name').replace(/\s+/g, ' ').trim().slice(0, 200), body: m[2] };
}

/* What a subagent sent this conversation while it ran (Claude Code's SendMessage to the main conversation), as Claude
   Code puts it in the conversation: an envelope, after a line saying what it is when it began a turn, and Claude Code's
   own words for the model after the envelope. Only the words inside the envelope are the message; text with no envelope
   is the message as it is. */
const AGENT_MESSAGE = /^\s*(?:Another Claude session sent a message:[ \t]*\r?\n)?<agent-message\b([^>]*)>\r?\n?([\s\S]*?)\r?\n?<\/agent-message>/;
function agentMessageOf(text) {
  const m = AGENT_MESSAGE.exec(typeof text === 'string' ? text : '');
  return m ? m[2] : String(text || '');
}

/* Claude Code tells the model of a background task that ended in a message of its own: { summary, status, result,
   toolId, event } of it, `result` being what a subagent answered ('' for none), `toolId` the call that started the task
   ('' when the message names none) and `event` what a monitor saw, the lines of a notice whose summary is
   `Monitor event: "…"` ('' for any other notice), which the Claude Code panel shows in a box under the line. */
const TASK_NOTICE = /^\s*<task-notification>([\s\S]*?)(?:<\/task-notification>|$)/;
const MONITOR_EVENT = /^Monitor event: "[\s\S]*"$/;
function taskNoticeOf(text) {
  const m = TASK_NOTICE.exec(typeof text === 'string' ? text : '');
  if (!m) return null;
  const tag = (name) => { const t = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(m[1]); return t ? t[1].replace(/\s+/g, ' ').trim().slice(0, 300) : ''; };
  const result = /<result>([\s\S]*?)<\/result>/.exec(m[1]);
  const summary = tag('summary');
  const event = MONITOR_EVENT.test(summary) ? /<event>([\s\S]*?)<\/event>/.exec(m[1]) : null;
  return { summary, status: tag('status'), result: result ? clip(result[1].trim()) : '', toolId: tag('tool-use-id'),
    event: event ? clip(event[1].replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).filter(Boolean).join('\n')) : '' };
}
/* The parts the Claude Code panel draws a task's end in, from the summary Claude Code gives and its status: a subagent's
   ('Agent "…" finished') or a background command's ('Background command "…" completed (exit code 0)', or failed with
   its exit code) as { kind: 'Agent' | 'Command', name, end: 'Finished' or 'Exit code N', failed }; null for any other,
   which stays a line of its words. */
const TASK_AGENT = /^Agent "([\s\S]+)" finished$/;
const TASK_COMMAND = /^Background command "([\s\S]+)" (?:completed \(exit code 0\)|failed with exit code (\d{1,10}))$/;
function taskLineOf(task) {
  const summary = task && typeof task.summary === 'string' ? task.summary : '';
  const a = task && task.status === 'completed' ? TASK_AGENT.exec(summary) : null;
  if (a && a[1].trim()) return { kind: 'Agent', name: a[1], end: 'Finished', failed: false };
  const c = TASK_COMMAND.exec(summary);
  if (!c || !c[1].trim()) return null;
  if (c[2] && task.status === 'failed') return { kind: 'Command', name: c[1], end: `Exit code ${c[2]}`, failed: true };
  return !c[2] && task.status === 'completed' ? { kind: 'Command', name: c[1], end: 'Finished', failed: false } : null;
}
/* The words of an event from outside the conversation, as `<channel source="…">…</channel>`: for each channel, its
   source, a colon and what it says; text with no channel tags is returned as it is. */
const CHANNEL = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/g;
function channelText(text) {
  const t = String(text || '');
  const parts = [];
  for (const m of t.matchAll(CHANNEL)) {
    const source = (/\bsource="([^"]*)"/.exec(m[1]) || [])[1] || '';
    const body = m[2].trim();
    parts.push(source ? `${source}: ${body}` : body);
  }
  return parts.length ? parts.join('\n\n') : t.trim();
}
/* The line for an event from outside the conversation (`text`): a single channel's message named as the Claude Code
   panel names it, "Message from channel @<source>", with its words; anything else "Event from outside the
   conversation" with channelText(). */
function eventLine(text) {
  const t = String(text || '').trim();
  const all = [...t.matchAll(CHANNEL)];
  const source = all.length === 1 && all[0].index === 0 && all[0][0].length === t.length ? (/\bsource="([^"]*)"/.exec(all[0][1]) || [])[1] || '' : '';
  if (source) return { label: `Message from channel @${source}`, text: all[0][2].trim() };
  return { label: 'Event from outside the conversation', text: channelText(t) };
}
/* A name on one line, at most 200 characters. */
const nameOf = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200);
/* The sender of what a subagent of this conversation said: `kind` 'subagent', its title, and `toolId`, the call that
   started it, when that is known. It names no conversation. */
const subagentSender = (title, toolId) => ({ kind: 'subagent', sourceId: '', sessionId: '', title: nameOf(title) || 'Subagent',
  ...(typeof toolId === 'string' && toolId ? { toolId } : {}) });
/* The rows of a task's end: its end as a line the page draws as the program's (`system`, with `raw`, the notice as it
   came), after what the subagent answered when the notice has it, as a message of the subagent's (a user item with its
   `sender`), unless `lineOnly`, as on a Claude Code page, whose panel draws the line alone. */
function taskRows(task, line, raw, lineOnly = false) {
  const parts = taskLineOf(task);
  const end = { kind: 'notice', level: 'info', text: line, unsolicited: true, system: true, ...(raw ? { raw } : {}), ...(parts ? { task: parts } : {}),
    ...(task && task.event ? { event: task.event } : {}) };
  if (!task || !task.result || lineOnly) return [end];
  return [{ kind: 'user', text: task.result, sender: subagentSender(parts && parts.kind === 'Agent' ? parts.name : '', task.toolId) }, end];
}
/* Appends a task's end (taskRows) to the turn in progress or, before any, to what the next turn takes, `by` saying
   whose that turn is. */
function addTaskRows(s, task, line, at, by, raw) {
  const turn = s.turn ? s.turn.id : null;
  for (const row of taskRows(task, line, raw, s.engine === 'claude')) {
    const r = append({ ...s, lastAt: at }, { ...row, turn, at, origin: 'task-notification' });
    s = s.turn ? r.s : { ...r.s, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by } };
  }
  return s;
}
const taskNoticeText = (t) => t.summary || (/^[a-z]+$/i.test(t.status) ? `A background task ${t.status.toLowerCase()}.` : 'A background task ended.');
/* A background task the previous session left running, which Claude Code reports once the conversation is resumed,
   ended with that session: its line takes the time of the last row before the turn in progress, not the time the
   notice came. */
const LEFT_RUNNING = /\bdidn['\u2019]t finish before the previous session ended$/;
function endedWithSession(s, task, at) {
  if (!task || !LEFT_RUNNING.test(task.summary)) return at;
  const turn = s.turn ? s.turn.id : null;
  for (let i = s.items.length - 1; i >= 0; i--) {
    const it = s.items[i];
    if (it && (turn === null || it.turn !== turn) && typeof it.at === 'number' && it.at > 0) return Math.min(it.at, at);
  }
  return at;
}

/* { sourceId, sessionId, title, body } when `text` is a message from another conversation, `body` being its words: the
   first line is the whole line Agent Tower puts before such a message, or it is a message from another Claude Code
   session (crossSessionOf); else null. */
function senderOf(text) {
  const t = typeof text === 'string' ? text : '';
  const m = messageLine.messageFrom(t);
  return m ? { sourceId: m.sourceId, sessionId: m.sessionId, title: m.title, body: m.body } : crossSessionOf(t);
}

/* A hand-off a conversation passed to its supervisor through Agent Tower (src/supervisors/relay.js handoffText): the
   conversation it names, as a sender with `handoff`, and what that conversation wrote; null for any other text. */
const HANDOFF = /^\s*Handoff from (?:"([^"\n]*)"|a conversation you (?:manage|lead)) \(([^)\s]+)\)/;
const HANDOFF_WROTE = /What it wrote:\r?\n/;
function handoffOf(text) {
  const t = typeof text === 'string' ? text : '';
  const m = HANDOFF.exec(t);
  const wrote = m ? HANDOFF_WROTE.exec(t) : null;
  const key = wrote ? supervisorLine.keyOf(m[2]) : '';
  if (!key) return null;
  const cut = key.indexOf(':');
  return { sender: { sourceId: cut < 0 ? 'claude-code' : key.slice(0, cut), sessionId: cut < 0 ? key : key.slice(cut + 1),
    title: nameOf(m[1]), handoff: true }, body: t.slice(wrote.index + wrote[0].length) };
}

/* What a message the user did not type is, for the rows the page draws of it before the agent gives it back: the copy
   the page queues or shows as it sends it, a row the agent holds, a message in Codex's own queue. `notice` { label,
   text, raw } for a notice an extension sent (one another conversation passed on too), which the page draws as
   Agent Tower's notice, `label` naming it as the notice in the log does and `raw` its words without the end line;
   `sender` and `body` for a message from another conversation or a hand-off, the conversation it is from and its words
   alone; null for any other text, a supervisor's message for the user among them. The words sent stay with the row
   that keeps them. */
function relayOf(text) {
  const t = splitEnd(String(text == null ? '' : text))[0];
  if (supervisorOf(t)) return null;
  const handed = handoffOf(t);
  if (handed) return { sender: handed.sender, body: handed.body };
  const enveloped = senderOf(t);
  if (enveloped && !isNotice(enveloped.body)) {
    return { sender: { sourceId: enveloped.sourceId, sessionId: enveloped.sessionId, title: enveloped.title }, body: enveloped.body };
  }
  const inner = (enveloped ? enveloped.body : t).replace(/^\s+/, '');
  const passed = enveloped ? handoffOf(inner) : null;
  if (passed) return { sender: passed.sender, body: passed.body };
  if (inner.startsWith(NOTICE_HEAD)) return { notice: { label: 'Agent Tower notice', text: clip(inner.slice(NOTICE_HEAD.length).trim()), raw: clip(inner) } };
  const parts = noticeParts(inner);
  return parts ? { notice: { label: parts.label, text: clip(parts.text), raw: clip(inner) } } : null;
}

/* What the `claude --bg` sessions a conversation started handed back, in the notice Agent Tower sends it of them
   (src/engines/claude/notices.js sessionLine): `jobs`, [{ job, title, result }] for each that finished with a result,
   `other`, whether the notice tells of anything more (a session that failed, stopped or waits, a command that ended),
   and `rest`, the words of those other news lines. */
const JOB_RESULT = /^- (?:"(.*?)" )?\(([^)\s]+)\) finished(?: at [^\n]*?)?\. Its result: (.+)$/;
function jobResults(text) {
  const jobs = [];
  const rest = [];
  for (const line of String(text || '').split('\n')) {
    const m = JOB_RESULT.exec(line);
    if (m && m[3].trim()) jobs.push({ job: m[2], title: nameOf(m[1]) || m[2], result: m[3].trim() });
    else if (/^- /.test(line)) rest.push(line.slice(2).trim());
  }
  return { jobs, other: rest.length > 0, rest };
}

/* ---------- formatting, shared with the tests ---------- */

function fmtDuration(ms) {
  if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;
}

function fmtCost(usd) {
  if (typeof usd !== 'number' || !isFinite(usd)) return '';
  if (usd === 0) return '$0.00';
  return usd < 0.01 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}

function fmtTokens(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}

/* `amazon-bedrock/us.xai.grok-4.7` -> `grok-4.7 (US)`, `qwen.qwen3-coder-30b-a3b-v1:0` -> `qwen3-coder-30b-a3b`:
   the geography stays, at the end, because the same model under another geography may not be callable from the Region
   OpenCode uses. A vendor prefix has only letters and hyphens, so the dot in `gpt-5.1` stays. */
function shortModel(id) {
  if (!id) return '';
  let s = String(id);
  s = s.slice(s.lastIndexOf('/') + 1);
  const region = REGION_PREFIX.exec(s);
  s = s.replace(REGION_PREFIX, '').replace(/^[a-z][a-z-]*\./, '');
  s = s.replace(/-v\d+(:\d+)?$/, '').replace(/-\d+:\d+$/, '').replace(/:\d+$/, '');
  return region ? `${s} (${REGIONS[region[1]]})` : s;
}

/* The token counts of one model call, from a usage event whose counts add up to its context, as Claude Code and OpenCode
   report them (`inInput` false), or whose input is the context and holds the cached tokens, as Codex reports them
   (`inInput` true). Counts that add up to neither, such as a whole turn's, give null. */
function usageParts(ev) {
  const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  const p = { input: n(ev.input), cacheRead: n(ev.cacheRead), cacheWrite: n(ev.cacheWrite), output: n(ev.output) };
  const used = n(ev.contextUsed);
  const sum = p.input + p.cacheRead + p.cacheWrite + p.output;
  if (!sum || !used) return null;
  if (sum === used) return { ...p, used, inInput: false };
  if (p.input === used && p.cacheRead + p.cacheWrite <= p.input) return { ...p, used, inInput: true };
  return null;
}

/* What a usage event says beyond the counts of the context, as Codex's do: where the agent compacts, the reasoning in
   the last call's output and the conversation's totals, with the counts of the call they came with. An event with none
   of them leaves `prev` as it is; one that leaves out a figure keeps the one before. */
function meterOf(prev, ev) {
  const n = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
  const count = (v) => n(v) || 0;
  const compactAt = n(ev.compactAt) ? ev.compactAt : null;
  const reasoning = n(ev.reasoning);
  const t = ev.totals && typeof ev.totals === 'object' ? ev.totals : null;
  const from = windowFromOf(ev.contextWindowFrom);
  if (compactAt == null && reasoning == null && !t && !from) return prev;
  const was = prev || {};
  return {
    windowFrom: from || was.windowFrom || null,
    compactAt: compactAt != null ? compactAt : was.compactAt || null,
    compactSource: compactAt != null ? (ev.compactSource === 'limit' || ev.compactSource === 'window' ? ev.compactSource : '') : was.compactSource || '',
    reasoning: reasoning != null ? reasoning : was.reasoning != null ? was.reasoning : null,
    totals: t ? { input: count(t.input), cacheRead: count(t.cacheRead), cacheWrite: count(t.cacheWrite), output: count(t.output),
      reasoning: count(t.reasoning), total: count(t.total) } : was.totals || null,
    lastCall: { input: count(ev.input), cacheRead: count(ev.cacheRead), cacheWrite: count(ev.cacheWrite), output: count(ev.output) },
  };
}

/* Whether the model list's window is one a turn's calls do not count in until the agent reports one (the turn's
   `windowGuessed`): in a Claude Code conversation, whose program's list names no window, the list's is the one the
   engine inferred from the [1m] mark or kept from an earlier report. Whatever the agent, the window a usage event
   reports comes before the list's, which is at most an earlier report: Codex's and OpenCode's lists keep the window
   last reported for the model. */
const listGuessed = (s) => s.engine === 'claude';

/* Where the window a usage event reports comes from (Codex's contextWindowFrom): { kind: 'setting' | 'config' |
   'default', value, asked?, file? }, or null. */
function windowFromOf(f) {
  if (!f || typeof f !== 'object' || !['setting', 'config', 'default'].includes(f.kind)) return null;
  const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  return { kind: f.kind, value: n(f.value), ...(n(f.asked) ? { asked: n(f.asked) } : {}), ...(typeof f.file === 'string' && f.file ? { file: f.file.slice(0, 1024) } : {}) };
}

const grouped = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/* One line for each count there is, for the context in use when the counts are those of the call that left it. */
function breakdownText(u, used) {
  if (!u || u.used !== used) return '';
  const tokens = (n) => `${grouped(n)} token${n === 1 ? '' : 's'}`;
  const lines = [];
  if (u.inInput) {
    const cached = [u.cacheRead ? `${grouped(u.cacheRead)} read from the cache` : '', u.cacheWrite ? `${grouped(u.cacheWrite)} written to it` : ''].filter(Boolean);
    if (u.input) lines.push(`Input: ${tokens(u.input)}${cached.length ? `, ${cached.join(' and ')}` : ''}`);
  } else {
    if (u.input) lines.push(`Input: ${tokens(u.input)}`);
    if (u.cacheRead) lines.push(`Cache read: ${tokens(u.cacheRead)}`);
    if (u.cacheWrite) lines.push(`Cache write: ${tokens(u.cacheWrite)}`);
  }
  if (u.output) lines.push(`Output: ${tokens(u.output)}`);
  return lines.join('\n');
}

/* head().contextDetail from a `context` event: positive counts only, at most CONTEXT_ROWS categories and memory files. */
const CONTEXT_ROWS = 40;
function contextDetailOf(ev) {
  const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : 0);
  const categories = (Array.isArray(ev.categories) ? ev.categories : [])
    .filter((c) => c && typeof c.label === 'string' && c.label.trim() && n(c.tokens)).slice(0, CONTEXT_ROWS)
    .map((c) => ({ label: oneLine(c.label, 80), tokens: n(c.tokens), ...(typeof c.id === 'string' && /^[a-z0-9_]{1,40}$/.test(c.id) ? { id: c.id } : {}),
      ...(c.free === true ? { free: true } : {}) }));
  const memoryFiles = (Array.isArray(ev.memoryFiles) ? ev.memoryFiles : [])
    .filter((f) => f && typeof f.path === 'string' && f.path && n(f.tokens)).slice(0, CONTEXT_ROWS)
    .map((f) => ({ path: f.path, tokens: n(f.tokens) }));
  const agents = (Array.isArray(ev.agents) ? ev.agents : [])
    .filter((a) => a && typeof a.name === 'string' && a.name.trim() && n(a.tokens)).slice(0, CONTEXT_ROWS)
    .map((a) => ({ name: oneLine(a.name, 80), tokens: n(a.tokens) }));
  /* A part's `since` in words: from the start, from the last compaction, or as given. */
  const sinceText = (v) => (v === 'compaction' ? 'since the last compaction' : v === 'start' || v === undefined || v === '' ? 'since the conversation began'
    : typeof v === 'string' ? oneLine(v, 80) : '');
  const parts = (Array.isArray(ev.parts) ? ev.parts : [])
    .filter((p) => p && typeof p.label === 'string' && p.label.trim() && n(p.tokens)).slice(0, CONTEXT_ROWS)
    .map((p) => ({ label: oneLine(p.label, 80), tokens: n(p.tokens), count: n(p.count), since: sinceText(p.since) }));
  const model = typeof ev.model === 'string' ? oneLine(ev.model.trim(), 200) : '';
  const modelId = typeof ev.modelId === 'string' ? oneLine(ev.modelId.trim(), 200) : '';
  const own = typeof ev.modelWindow === 'number' && isFinite(ev.modelWindow) && ev.modelWindow >= 0 ? { modelWindow: n(ev.modelWindow) } : {};
  const d = { used: n(ev.used), window: n(ev.window), ...own, autoCompactAt: n(ev.autoCompactAt), categories, parts, memoryFiles, agents,
    ...(model ? { model } : {}), ...(modelId ? { modelId } : {}) };
  return d.used || d.window || d.autoCompactAt || categories.length || parts.length || memoryFiles.length || agents.length ? d : null;
}
/* Whether an account counts nothing: the window and the compaction point alone, as a switch of model gives them. */
const countsNothing = (d) => !d.used && !d.categories.length && !d.parts.length && !d.memoryFiles.length && !d.agents.length;
/* What still holds of the agent's account once the context changed under it: the window it counts in, the model's
   where it says it, and the point where it compacts. */
function keptDetail(d) {
  return d && (d.autoCompactAt || d.window) ? { used: 0, window: d.window || 0, ...(d.modelWindow === undefined ? {} : { modelWindow: d.modelWindow }),
    autoCompactAt: d.autoCompactAt || 0, categories: [], parts: [], memoryFiles: [], agents: [] } : null;
}

/* A model's id without the mark of the window it is offered with: Claude Code names the model of a reply
   "claude-opus-5-5[1m]" where the one picked is "claude-opus-5-5". */
const unmarked = (id) => String(id || '').replace(/\[[^\]]*\]$/, '');

function contextPct(used, window) {
  return window > 0 && typeof used === 'number' ? Math.round((used / window) * 100) : null;
}

/* The window a reply's share of the context is of: the model's whole window, for the share the page writes under
   the replies and over the tool calls. The agent's own account names it where it gives one: its window, else
   the model's it gives beside a lower one it counts in to compact sooner (`modelWindow`), which the ring shows, as
   Claude Code counts 400,000 of a model's million; else, and where the account says the model's window is not the one
   it counts in (`modelWindow` 0), the turn's, from the agent's usage. */
const shareWindow = (s, turn) => {
  const d = s.contextDetail;
  const own = d && d.window > 0 ? (d.modelWindow === undefined ? d.window : d.modelWindow) : 0;
  return own > 0 ? own : turn.contextWindow;
};
/* The window a row's share is of while its turn runs: shareWindow's, but not the model list's alone, which in a Claude
   Code conversation is one the engine inferred or kept from an earlier report (listGuessed, the turn's `windowGuessed`). Until
   the agent reports one, a call waits for it (callShares): no share is written without a window. */
const callWindow = (s, turn) => {
  const w = shareWindow(s, turn);
  return turn.windowGuessed && w === turn.contextWindow ? 0 : w;
};

/* OpenCode's replay of a saved turn has no times and no usage, so a duration under a second and a context share
   without usage are left out; they would show as 0s and ctx 0%. A Codex turn that took any time at all says it, 0s
   under a second. */
function showsDuration(f, engine) {
  return !!f && (f.durationMs >= 1000 || (engine === 'codex' && f.durationMs > 0));
}
const LONG_MARK = /\[1m\]$/i;
/* A model's name without its provider's part, the geography and Anthropic in front of it or the [1m] mark:
   claude/claude-opus-5-5[1m] and global.anthropic.claude-opus-5-5 are both claude-opus-5-5. */
const bareModel = (m) => {
  const name = String(m || '');
  return unmarked(name.slice(name.lastIndexOf('/') + 1)).replace(/^(?:[a-z]+\.)?anthropic\./i, '').toLowerCase();
};
/* Whether `a` and `b` name one model with one window: the same id, or the same bareModel() with the [1m] mark on both
   or on neither, as a replayed reply's model (claude/claude-opus-5-5[1m]) names the pick it ran on
   (claude/global.anthropic.claude-opus-5-5[1m]). A model and its [1m] version may have windows of their own. */
const sameWindowModel = (a, b) => {
  const x = String(a || ''), y = String(b || '');
  if (!x || !y) return false;
  return x === y || (!!bareModel(x) && bareModel(x) === bareModel(y) && LONG_MARK.test(x) === LONG_MARK.test(y));
};
/* Whether `id`, a model named with the [1m] mark, is `to`, the model the conversation's pick resolves to, named
   without the mark: one whose own window is the long one, as Claude Code's list resolves
   "global.anthropic.claude-opus-5-5[1m]" to "global.anthropic.claude-opus-5-5". */
function resolvesUnmarked(id, to) {
  return LONG_MARK.test(String(id || '')) && typeof to === 'string' && !!to && !LONG_MARK.test(to) && bareModel(to) === bareModel(id);
}
/* The model as a reply's figures name it: in a Codex conversation without the codex/ the engine puts in front of a
   turn's model, then without the openai. in front, and shortModel()'s
   name otherwise. In a Claude Code conversation the [1m] mark the engine gives the model of a
   pick named with it stays only where the pick resolves to a model named with it (`to`, head().pickResolved):
   a model whose long context is a model of its own, as "us.anthropic.claude-sonnet-4-6[1m]", and not one whose own
   window is the long one (resolvesUnmarked). */
function figureModel(id, engine, to) {
  if (engine === 'codex') return String(id || '').replace(/^codex\//, '').replace(/^openai\./, '');
  return shortModel(engine === 'claude' && resolvesUnmarked(id, to) ? unmarked(id) : id);
}
/* The rows written before the pick's resolution was known (`to`, 'ui.pick'), with the model it resolves to named
   without the [1m] mark the engine gave it: the figures under the replies, over the calls and after the thinking and
   text rows, every reply's model being named by the pick as it stands. */
function unmarkShown(s, to) {
  const bare = bareModel(to);
  if (!bare) return s;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = (name) => new RegExp(`(^| · )(${esc(name)})\\[1m\\](?= |$)`, 'gi');
  const inText = named(bare.replace(/^claude-/, ''));
  const inModel = new RegExp(`^(${esc(bare)})\\[1m\\]`, 'i');
  const fix = (t) => (typeof t === 'string' ? t.replace(inText, '$1$2') : t);
  let out = s;
  for (const it of s.items) {
    if (!it) continue;
    const patch = {};
    if (it.kind === 'figures') {
      if (typeof it.model === 'string' && inModel.test(it.model)) patch.model = it.model.replace(inModel, '$1');
      if (fix(it.text) !== it.text) patch.text = fix(it.text);
    } else if (it.kind === 'tool') {
      if (fix(it.callFigures) !== it.callFigures) patch.callFigures = fix(it.callFigures);
    }
    if (it.callFacts && typeof it.callFacts.model === 'string' && inModel.test(it.callFacts.model)) patch.callFacts = { ...it.callFacts, model: it.callFacts.model.replace(inModel, '$1') };
    if (typeof it.rowModel === 'string' && fix(it.rowModel) !== it.rowModel) patch.rowModel = fix(it.rowModel);
    if (Object.keys(patch).length) out = replace(out, it.id, patch);
  }
  return out;
}
/* A reply's figures. In a Claude Code conversation (`engine` 'claude') the cost to three places below a dollar. In a
   Claude Code or OpenCode conversation the model as the Claude Code panel names it, without the claude- in front of its
   name or the geography after it, then the effort level as the agent gives it and `fast` when the reply came in fast
   mode, "opus-5-5 medium fast". */
function figuresText(f, engine) {
  const cc = engine === 'claude';
  const parts = [showsDuration(f, engine) ? fmtDuration(f.durationMs) : ''];
  if (f.contextUsed > 0 && f.contextPct != null) parts.push(`ctx ${f.contextPct}%`);
  else if (f.contextUsed > 0) parts.push(`ctx ${fmtTokens(f.contextUsed)}`);
  if (f.costUsd != null) parts.push(`cost ${cc && f.costUsd > 0 && f.costUsd < 1 ? `$${f.costUsd.toFixed(3)}` : fmtCost(f.costUsd)}`);
  const model = engine !== 'codex' ? String(f.model || '').replace(/ \([^)]*\)$/, '').replace(/^claude-/, '') : f.model;
  if (model) parts.push([model, f.effort, f.fast === true ? 'fast' : ''].filter(Boolean).join(' '));
  return parts.filter(Boolean).join(' · ');
}

/* The figures over a call's row: the context share, the cost and the model with its effort as they stand in the turn
   (figuresText, by endTurn's rules), without a duration, which the row's delay after the message gives. A call takes
   them when it comes and again with the usage of the reply that made it ('usage', the turn's sinceUsage). As
   { callFigures, callFacts }: a Claude Code call before its turn knows the window shows no context, as no share is
   written with no window, and keeps the figures it stood at in `callFacts` for its share once the window is known
   (callShares); a call of another agent shows its tokens. */
function callFigures(s) {
  const turn = s.turn;
  if (!turn) return { callFigures: '', callFacts: null };
  const own = s.engine !== 'claude' || turn.contextUsed != null;
  const used = turn.contextUsed != null ? turn.contextUsed : own ? s.contextUsed : 0;
  const facts = {
    durationMs: 0, contextUsed: used || 0, contextPct: contextPct(used, callWindow(s, turn)), costUsd: s.costKnown && own ? s.costUsd : null,
    model: figureModel(turn.replyModel || turn.modelId, s.engine, s.pickResolved), effort: turn.effort || '', fast: turn.fast === true,
  };
  const waits = s.engine === 'claude' && facts.contextPct == null && facts.contextUsed > 0;
  return { callFigures: figuresText(waits ? { ...facts, contextUsed: 0 } : facts, s.engine), callFacts: waits ? facts : null };
}

/* The calls of the turn's newest reply, those the turn's latest usage with calls was of (`lastCalls`), while nothing
   the model wrote in the turn came after them; [] otherwise, and on a Codex page. The figures on the newest reply's
   line are kept up to date until a newer reply shows: a reply that waited on a request has the cost the
   program counts once it is answered, and a turn that ends at its calls, as when one is declined, has the turn's. */
function newestCalls(s) {
  const turn = s.turn;
  const ids = turn && Array.isArray(turn.lastCalls) ? turn.lastCalls : [];
  if (!ids.length || s.engine === 'codex') return [];
  const last = lastItem(s, (it) => !!it && it.turn === turn.id && (it.kind === 'tool' || it.kind === 'text' || it.kind === 'reasoning'));
  return last && ids.includes(last.id) ? ids : [];
}

/* The model a row of the turn in progress came from, with its effort, as written after a thinking
   row's time: "sonnet-5-5 medium"; '' outside a turn. */
function rowModel(s) {
  const turn = s.turn;
  if (!turn) return '';
  return figuresText({ durationMs: 0, contextUsed: 0, costUsd: null, model: figureModel(turn.replyModel || turn.modelId, s.engine, s.pickResolved), effort: turn.effort || '', fast: turn.fast === true }, s.engine);
}

/* The engines whose pages write a call's figures over each row of words and thinking (rowFigures): those of the panel
   look (src/engines/registry.js look), as the Claude Code panel does. */
const ROW_FIGURES = new Set(engineRegistry.ids((d) => d.look === 'panel'));
/* The figures a new row of words or thinking of the turn in progress takes, as fields of the row. On a page of the panel
   look they are those of a call (callFigures), kept in `rowModel` with `callFacts` while a Claude Code turn's
   window is not known; they go over each row, a row of words between two calls of the turn included: the official
   panel draws each block of a reply as a message of its own. Elsewhere the model with its effort (rowModel). */
function rowFigures(s) {
  if (!ROW_FIGURES.has(s.engine)) return { rowModel: rowModel(s) };
  const f = callFigures(s);
  return { rowModel: f.callFigures, ...(f.callFacts ? { callFacts: f.callFacts } : {}) };
}
/* Row `id`, given `fields` by rowFigures(), taking the figures of the reply it came from with the calls made since the
   last usage (case 'usage'), on a page of the panel look. */
function awaitsUsage(s, id, fields) {
  if (!ROW_FIGURES.has(s.engine) || !s.turn) return s;
  return { ...s, turn: { ...s.turn, sinceUsage: [...(s.turn.sinceUsage || []), id], ...(fields.callFacts ? { unwindowed: true } : {}) } };
}
/* The patch that gives row `id` the figures `figures` of callFigures(): a call's in its callFigures, a row of words or
   thinking's in its rowModel. */
function figuresPatch(s, id, figures) {
  const it = s.items[indexOf(id)];
  return it && it.kind !== 'tool' ? { rowModel: figures.callFigures, callFacts: figures.callFacts } : figures;
}

/* The calls of the turn in progress that waited for its window, and its rows of words and thinking that did
   (rowFigures), with their shares of it once it is known. */
function callShares(s) {
  const turn = s.turn;
  if (!turn || !turn.unwindowed || !(turn.contextWindow > 0) || !(callWindow(s, turn) > 0)) return s;
  for (const it of s.items) {
    if (!it || it.turn !== turn.id || !it.callFacts || !['tool', 'text', 'reasoning'].includes(it.kind)) continue;
    const text = figuresText({ ...it.callFacts, contextPct: contextPct(it.callFacts.contextUsed, callWindow(s, turn)) }, s.engine);
    s = replace(s, it.id, it.kind === 'tool' ? { callFigures: text, callFacts: null } : { rowModel: text, callFacts: null });
  }
  return { ...s, turn: { ...s.turn, unwindowed: false } };
}

/* The rows that show a reply's figures on a Claude Code page: its turn's figures under the reply where the turn ended,
   else a row of words, thinking or a call. */
const LINE_KINDS = new Set(['figures', 'text', 'reasoning', 'tool']);
/* The figures `text` of a reply's line (figuresText, callFigures) as they stand once a compaction has emptied the
   context, as written on the newest reply: "ctx 0%" for a line that showed a share and the cost so
   far, the duration and the model where they were; null for a line that showed neither a share nor a cost. */
function emptiedFigures(s, text) {
  const parts = String(text || '').split(' \u00b7 ').filter(Boolean);
  const counted = (p) => p.startsWith('ctx ') || p.startsWith('cost ');
  const from = parts.findIndex(counted);
  if (from < 0) return null;
  const rest = parts.filter((p) => !counted(p));
  const cost = s.costKnown ? figuresText({ durationMs: 0, contextUsed: 0, costUsd: s.costUsd }, s.engine) : '';
  const share = parts.some((p) => p.startsWith('ctx ')) ? ['ctx 0%'] : [];
  return [...rest.slice(0, from), ...share, ...(cost ? [cost] : []), ...rest.slice(from)].join(' \u00b7 ');
}
/* The newest reply's line, its id, where it shows a share or a cost; '' otherwise. */
function newestLine(s) {
  const it = lastItem(s, (x) => !!x && LINE_KINDS.has(x.kind) && x.quiet !== true && x.hidden !== true);
  return it && emptiedFigures(s, lineText(it)) != null ? it.id : '';
}
const lineText = (it) => (it.kind === 'figures' ? it.text : it.kind === 'tool' ? it.callFigures : it.rowModel);
/* Line `id` (newestLine) given the figures of a context a compaction emptied (emptiedFigures). */
function emptyLine(s, id) {
  const it = s.items[indexOf(id)];
  const text = it ? emptiedFigures(s, lineText(it)) : null;
  if (text == null) return s;
  if (it.kind === 'figures') return replace(s, id, { text, contextUsed: 0, contextPct: 0, ...(s.costKnown ? { costUsd: s.costUsd } : {}) });
  return replace(s, id, it.kind === 'tool' ? { callFigures: text, callFacts: null } : { rowModel: text, callFacts: null });
}

function clip(text, max = MAX_SHOWN) {
  const s = String(text == null ? '' : text);
  return s.length > max ? `${s.slice(0, max)}\n… (${s.length - max} more characters)` : s;
}

/* How much of a retry's error message (`cause`) the state keeps, in characters; the page's note shows less
   (media/retry-note.js). */
const CAUSE_KEPT = 500;

function oneLine(s, max = 200) {
  const line = String(s).split('\n').find((l) => l.trim()) || '';
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/* The words after a tool's name on its card: the command, path or pattern it was called with, or the questions of
   OpenCode's question tool. A shell command that says what it does (Claude Code's Bash, OpenCode's bash) is named by
   that description, as the Claude Code panel names it; the command shows when the row opens. A file Claude Code sends
   you (SendUserFile, `engine` 'claude') is named by the names of the files it sends, as the panel lists them after the
   row's name. */
/* A supervisor's tool, as OpenCode names it (chat/opencode-plugin/agent-work-plan/index.js), maybe after a prefix, and
   as Codex names the work plan server's (<server>_<tool>); the same pattern as chat/src/host/supervise.js TOOL. */
const SUPERVISE_TOOL = /(?:^|[_.:/-])supervise_(?:relay|manage|take_lead|hand_over|model|open|resume|close|archive|transfer|draft|peek|list)$/;
/* What a supervisor's tool call is about: the conversation or conversations it names (`to`, `key`, `ids`), then what
   it passes on or does (`text`, `op`), joined with " · ". The page names each conversation by its title where it knows
   one (chat.js superviseSummary). */
function superviseSummary(input) {
  const part = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const who = [part(input.to) || part(input.key), part(input.ids), part(input.folder)].filter(Boolean).join(' ');
  const what = part(input.op) ? [part(input.op), part(input.value)].filter(Boolean).join(' ') : part(input.text);
  return [who, what].filter(Boolean).join(' \u00b7 ');
}
function summarizeInput(name, input, engine) {
  if (!input || typeof input !== 'object') return '';
  if (SUPERVISE_TOOL.test(String(name || ''))) return oneLine(superviseSummary(input));
  if (engine === 'claude' && name === 'SendUserFile') return oneLine(claudeToolNames.sentWords(input), 1000);
  const described = shellDescription(name, input);
  if (described) return oneLine(described);
  /* The Claude Code panel names a call that starts a subagent by its task's description, whatever the order of its
     fields. */
  if (SUBAGENT_NAMED.has(String(name || '')) && typeof input.description === 'string' && input.description.trim()) return oneLine(input.description);
  if (typeof input.command === 'string') return oneLine(input.command);
  if (Array.isArray(input.questions)) {
    const asked = input.questions.map((q) => q && (q.question || q.header)).filter((q) => typeof q === 'string' && q);
    if (asked.length) return oneLine(asked.join(' · '));
  }
  const where = input.path || input.file_path || input.cwd;
  if (typeof input.pattern === 'string') return oneLine(where ? `${input.pattern}  in ${where}` : input.pattern);
  if (typeof where === 'string') {
    if (name === 'read_file' && (input.offset || input.limit)) {
      const from = Number(input.offset) || 1;
      return input.limit ? `${where}:${from}-${from + Number(input.limit) - 1}` : `${where}:${from}-`;
    }
    return oneLine(where, FILE_PATH_MAX);
  }
  const first = Object.values(input).find((v) => typeof v === 'string');
  /* OpenCode's tools name their file filePath: words that are the file's path are cut as a path is. */
  if (first) return oneLine(first, first === pick(input, PATH_KEYS) ? FILE_PATH_MAX : undefined);
  const json = JSON.stringify(input);
  return json === '{}' ? '' : oneLine(json);
}

/* Whether a shell command's output ends with a non-zero exit code, as OpenCode writes it ("Exit code: 2") while it
   reports the call as finished. */
const SHELLS = new Set(['bash', 'shell', 'Bash', 'exec_command', 'local_shell']);
function exitFailed(name, content) {
  if (!SHELLS.has(String(name || ''))) return false;
  const m = /(?:^|\n)\s*Exit code:?\s*(-?\d+)\s*$/.exec(String(content || ''));
  return !!m && Number(m[1]) !== 0;
}
/* The shell tools whose input may carry a `description` of the command beside it. */
const DESCRIBED_SHELLS = new Set([...SHELLS, 'PowerShell']);
/* What a shell call says its command does, or '' for any other call or one that says nothing. */
function shellDescription(name, input) {
  if (!DESCRIBED_SHELLS.has(String(name || '')) || !input || typeof input.command !== 'string') return '';
  return typeof input.description === 'string' ? input.description.trim() : '';
}

/* What Codex read a command as (its input's commandActions): [{ type: 'read' | 'listFiles' | 'search', name?, path?,
   query? }], or null when it gave none or one it could not read, whose command then stays a command's row. */
const ACTION_TYPES = new Set(['read', 'listFiles', 'search']);
function actionsOf(name, input) {
  if (!SHELLS.has(String(name || '')) || !input || !Array.isArray(input.commandActions) || !input.commandActions.length) return null;
  const out = [];
  for (const a of input.commandActions.slice(0, 50)) {
    if (!a || !ACTION_TYPES.has(a.type)) return null;
    const one = { type: a.type };
    for (const k of ['name', 'path', 'query']) if (typeof a[k] === 'string' && a[k] && !/[\0\n]/.test(a[k])) one[k] = a[k].slice(0, 1000);
    out.push(one);
  }
  return out;
}
/* The file a command that only read one file read, which its row links. */
function actionFile(actions) {
  if (!actions || actions.length !== 1 || actions[0].type !== 'read') return null;
  const p = actions[0].path || '';
  return p && p.length <= 1024 ? { path: p } : null;
}
/* The names an MCP call's row shows (Codex's toolCall.mcp): { server, tool, serverTitle, toolTitle?, invoking?,
   invoked? }, or null. */
function mcpOf(mcp) {
  if (!mcp || typeof mcp !== 'object') return null;
  const s = (v, max = 200) => (typeof v === 'string' && v.trim() ? oneLine(v.trim(), max) : '');
  const out = { server: s(mcp.server), tool: s(mcp.tool), serverTitle: s(mcp.serverTitle) || s(mcp.server) };
  for (const k of ['toolTitle', 'invoking', 'invoked']) if (s(mcp[k])) out[k] = s(mcp[k]);
  return out.serverTitle ? out : null;
}
/* The files a whole turn's diff changed (Codex's turn/diff/updated detail.files): [{ path, kind, added, removed }]. */
function turnFiles(detail) {
  const files = detail && Array.isArray(detail.files) ? detail.files : null;
  if (!files) return null;
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  return files.filter((f) => f && typeof f.path === 'string' && f.path && f.path.length <= 1024 && !/[\0\n]/.test(f.path)).slice(0, 500)
    .map((f) => ({ path: f.path, kind: ['add', 'delete', 'update'].includes(f.kind) ? f.kind : 'update', added: n(f.added), removed: n(f.removed) }));
}

function inputText(input) {
  try {
    return clip(JSON.stringify(input == null ? {} : input, null, 2));
  } catch (e) {
    return String(input);
  }
}

const ERROR_LABELS = {
  auth: "Couldn't sign in",
  permission: 'Access denied',
  modelNotEnabled: 'Model not enabled',
  throttled: 'Throttled',
  contextTooLong: 'Conversation too long for this model',
  badRequest: 'Request rejected',
  refused: 'Refused',
  unavailable: 'Model unavailable',
  aborted: 'Stopped',
};
/* 'stuck', 'notStarted' (the agent's program could not be started, or quit before it was ready), 'exited' (the
   program quit while a turn ran) and 'disconnected' (OpenCode no longer reads the events of its own server) have no
   label: their messages say what happened and what to change, and the model is not at fault. */

/* The agents whose own panels show an error's words with no label before them: Claude Code's and Codex's. */
const UNLABELLED = new Set(['claude', 'codex']);
/* The agents whose own interfaces point to another model when a limit of the account's stops a turn: OpenCode's TUI
   ends the notices it draws at OpenCode's own limits with the key that lists the models
   (packages/tui/src/component/usage.tsx useLimitNotice). */
const SWITCH_AT_LIMIT = new Set(['opencode', 'antigravity']);
function errorText(error, engine) {
  if (!error) return 'The turn failed.';
  if (typeof error === 'string') return error;
  const label = UNLABELLED.has(engine) ? '' : ERROR_LABELS[error.kind];
  const msg = error.message || '';
  return label ? (msg ? `${label}: ${msg}` : label) : msg || 'The turn failed.';
}

/* The agent whose program a turn's error says is not installed (notInstalled true or kind 'notInstalled', the agent in
   `engine`), as a notice's `install` { engine, name }, by which the page draws Install <name> (chat.js paintInstall);
   null for any other error. `name` is what the agent's install gives (src/engines/registry.js install.name). */
function installOf(error) {
  if (!error || typeof error !== 'object' || (error.notInstalled !== true && error.kind !== 'notInstalled')) return null;
  const d = engineRegistry.byId(typeof error.engine === 'string' ? error.engine : '');
  return d ? { engine: d.id, name: d.install.name } : null;
}

/* A turn that OpenCode had not stopped within the wait after Stop, so the extension ended it (opencode/index.js
   watchStop). Its message says what happens next and has no label, since the model is not at fault; the messages
   queued behind it are dropped as for any stop. */
const stuckEnd = (ev) => ev.reason === 'error' && !!ev.error && ev.error.kind === 'stuck';

/* What ended a program that quit while a turn ran, from the words its engine gives: "Claude Code exited on SIGKILL.",
   "... exited with code 1.", "OpenCode exited (SIGKILL)", "OpenCode exited (code 1)". */
const EXIT_WORDS = /\bexited (?:with code (-?\d+)|on (SIG[A-Z0-9]+))|\bexited \((?:(SIG[A-Z0-9]+)|code (-?\d+))\)/;
/* OpenCode's words for its program quitting (chat/src/opencode/client.js shut, index.js processGone), which its engine
   gives as an error of no particular kind; and Antigravity's, which the same client words with its label (shut). */
const OPENCODE_EXIT = /^OpenCode (?:exited \(|stopped$)/;
const EXIT_SAID = Object.freeze({ opencode: OPENCODE_EXIT, antigravity: /^Antigravity exited \(/ });
/* The lines of a program's error output that the Claude Code panel takes for words of its own (its page's u0e()): those
   with a letter, other than a log line (a time, then a level in brackets) and a stack's line; an output of
   ERRORS_CUT characters or more lost its start, so its first line is not counted. */
const LOG_HEAD = /^(?:\d{4}-\S+Z \[[A-Z]+\] |\s+at )/;
const ERRORS_CUT = 2040;
function outputWords(output) {
  const lines = String(output || '').split('\n');
  return lines.slice(String(output || '').length >= ERRORS_CUT ? 1 : 0).filter((l) => /\p{L}/u.test(l) && !LOG_HEAD.test(l)).join('\n').trim();
}
/* An error output as the panel shows it (its page's XA(), and for an output of one line its eQe()): { text, lostStart }.
   A line alone is that line. Otherwise the output without the log lines, each with the stack lines under it, those of
   ERROR and WARN put back at the end; without lines of ==== only; a line beginning "panic" first; an output that lost
   its start without the part line before its first log line. An output with no letter outside its log lines is shown
   whole. `lostStart`: the output lost its start and what is shown still begins with the cut line. */
const LOG_LINES = /^\d{4}-\S+Z \[[A-Z]+\] .*(?:\n +at .*)*\n?/gm;
const LOST_START = /^(?!\d{4}-\S+Z \[).*(?:\n +at .*)*\n(?=\d{4}-\S+Z \[)/;
const LOUD_LOG = /^\S+ \[(?:ERROR|WARN)\]/;
const RULES = /^={4,}$\n?/gm;
const PANIC = /^panic\b.*$\n?/m;
function panelOutput(output) {
  const raw = String(output || '');
  const cut = raw.length >= ERRORS_CUT;
  const all = raw.replace(/\r\n/g, '\n');
  if (!cut && !all.trim().includes('\n')) return { text: raw.trim(), lostStart: false };
  const whole = cut ? all.replace(LOST_START, '') : all;
  const rest = whole.replace(LOG_LINES, '').trimEnd();
  if (!/\p{L}/u.test(rest)) return { text: all, lostStart: cut };
  const loud = (whole.match(LOG_LINES) || []).filter((l) => LOUD_LOG.test(l)).join('');
  const panic = PANIC.exec(rest);
  const body = rest.replace(RULES, '');
  return { text: `${(panic ? `${panic[0].trimEnd()}\n${body.replace(PANIC, '')}` : body).trimEnd()}\n${loud}`.trimEnd(),
    lostStart: !panic && cut && whole === all && all.search(LOG_LINES) !== 0 };
}
/* An error output as the panel shows it under an ordinary error: panelOutput's, the indent its lines share taken off. */
function shownOutput(output) {
  const lines = panelOutput(output).text.trimEnd().replace(/^\n+/, '').split('\n');
  const indent = Math.min(...lines.map((l) => l.search(/[^ ]|$/)));
  return lines.map((l) => l.slice(indent)).join('\n');
}
/* The first sentence of the Claude Code panel's error for a program that quit (its host's getProcessExitError()), as
   its page shows it, by what ended the program; '' when that is not known. */
function exitSentence(by) {
  if (/^SIG[A-Z0-9]+$/.test(by)) return `Error: Claude Code process terminated by signal ${by}.`;
  const code = /^exit code (-?\d+)$/.exec(by);
  return code ? `Error: Claude Code process exited with code ${code[1]}.` : '';
}
/* What Details opens to in the box of a Claude Code program that stopped unexpectedly, as the panel's page has it (its
   eQe()): the error output as panelOutput shows it, then on its own line the error's first sentence. `open`: Details
   is open from the start, as the output may say why the program stopped: it has a letter once its DEBUG and VERBOSE log
   lines, and the cut line of an output that lost its start, are left out. `end`: it opens at its end, for an output
   that lost its start. */
const QUIET_LOGS = /^\d{4}-\S+Z \[(?:DEBUG|VERBOSE)\] .*$/gm;
const CUT_LINE = /^(?!\d{4}-\S+Z \[).*\n/;
function exitDetails(stderr, sentence) {
  const shown = stderr ? panelOutput(stderr) : { text: '', lostStart: false };
  const words = shown.lostStart ? shown.text.replace(CUT_LINE, '') : shown.text;
  const output = clip(shown.text.trimEnd().replace(/^\n+/, ''), 4000);
  return { details: output ? `${output}\n${sentence}` : sentence, open: /\p{L}/u.test(words.replace(QUIET_LOGS, '')), end: shown.lostStart };
}
/*
 * The page's `exited` for a turn that ended because the agent's program quit while it ran, or null for any other end:
 * `by`, the signal or "exit code N" when the error gives it (its `signal` or `exitCode`, else its words), '' when not,
 * and `details`, what Details opens to: what the engine said, or on a Claude Code page, once what ended the program is
 * known, the panel's words for it under its error output (exitDetails), with `open` when Details is open from the
 * start and `end` when it opens at its end. The Claude Code panel's new look tells of it in a box over the log rather
 * than in it. A Codex conversation keeps its notice, as Codex's own page has one.
 * A program that ended with exit code 1 having written words of its own to its error output (the error's `stderr`) is
 * told of by the panel as an ordinary error in that box, not as one that stopped unexpectedly (its page's a6()): then
 * `failed` is true and `output` is that output as the panel shows it.
 */
function exitOf(error, engine) {
  if (!error || typeof error !== 'object' || engine === 'codex') return null;
  const message = String(error.message || '');
  if (error.kind !== 'exited' && !(Object.prototype.hasOwnProperty.call(EXIT_SAID, engine) && EXIT_SAID[engine].test(message))) return null;
  const signal = typeof error.signal === 'string' && /^SIG[A-Z0-9]+$/.test(error.signal) ? error.signal : '';
  const code = Number.isInteger(error.exitCode) ? error.exitCode : null;
  const m = signal || code != null ? null : EXIT_WORDS.exec(message);
  const by = signal || (code != null ? `exit code ${code}` : m ? m[2] || m[3] || `exit code ${m[1] || m[4]}` : '');
  const stderr = typeof error.stderr === 'string' ? error.stderr : '';
  if (by === 'exit code 1' && outputWords(stderr)) return { by, details: clip(message.trim(), 4000), failed: true, output: clip(shownOutput(stderr), 4000) };
  const sentence = engine === 'claude' ? exitSentence(by) : '';
  if (!sentence) return { by, details: clip(message.trim(), 4000) };
  const d = exitDetails(stderr, sentence);
  return { by, details: d.details, ...(d.open ? { open: true } : {}), ...(d.end ? { end: true } : {}) };
}

/* The grey line at the end of turn `turnId` of `s` whose agent's program quit while it ran (exitOf's `exit`), after the
   reply it cut short, in the words of the box over the log (chat.js exitWords): the box goes with the next message,
   and without the line a reply cut short would then read as one that ended. For a turn that had shown nothing of its
   own yet there is no reply to cut. A Codex page has none: its turn ends in the notice Codex's own page has. */
function cutWords(s, turnId, exit) {
  const agent = AGENT_NAMES[s.engine] || 'The agent';
  const replied = s.items.some((it) => it && it.turn === turnId && it.hidden !== true && !['user', 'notice', 'figures'].includes(it.kind));
  if (exit && exit.failed === true) return replied ? `The reply was cut off because the ${agent} process exited with code 1.` : `The ${agent} process exited with code 1 before it replied.`;
  return replied ? `The reply was cut off because ${agent} stopped unexpectedly.` : `${agent} stopped unexpectedly before it replied.`;
}

/* Claude Code's panel ends a turn the user stopped with no line of its own: the call it stopped says Stopped. */
/* The engines whose page ends a turn you stopped with its own Interrupted row (chat.js paintInterrupted), as the Claude
   Code panel's new look does, so that it takes no Stopped. notice besides: those of the panel look
   (src/engines/registry.js look). */
const STOP_ROW_ENGINES = new Set(engineRegistry.ids((d) => d.look === 'panel'));
const END_NOTICES = {
  aborted: ['info', 'Stopped.'],
  maxTokens: ['info', "The reply reached the model's output limit and was cut off."],
  refused: ['error', 'The model declined to answer.'],
  reasoningOnly: ['info', "The model's reply had reasoning but no text."],
  toolUse: ['info', 'The turn ended while the model still wanted to call tools.'],
};
/* Whether a turn in progress that ends with turnEnd `ev` gets a notice in the log on a page of `engine` (endTurn): an
   error but one that says the agent's program quit (exitOf), told in a box over the log, and a Codex safety stop
   (`banner`), told by the banner over the message box; or an end of END_NOTICES but a stop on a page that ends the
   turn with its own Interrupted row. */
function endsWithNotice(ev, engine) {
  if (ev.reason === 'error') return !exitOf(ev.error, engine) && !(ev.error && ev.error.banner === true);
  return !!END_NOTICES[ev.reason] && !(ev.reason === 'aborted' && STOP_ROW_ENGINES.has(engine));
}

/* The outcomes a toolResult may carry (src/engines/contract.js): the user declined the call, stopped it, approved a plan
   or kept the agent planning. */
const TOOL_OUTCOMES = Object.freeze(['declined', 'interrupted', 'approved', 'kept']);
/* The words Claude Code's engine gives for the end of a call's row that no answer of the user's ended (toolResult
   `endWord`). */
const CLAUDE_END_WORDS = Object.freeze(['Not run', 'Blocked', 'Withheld', 'Stopped']);
/* The fields of a Claude Code toolResult `ev` that say what its row writes at its end besides the user's answer
   (src/engines/claude/mapper.js rowEndOf), kept only when of the expected type and length. */
function claudeRowEnd(ev) {
  const word = (v, most) => typeof v === 'string' && v.length > 0 && v.length <= most;
  return {
    ...(CLAUDE_END_WORDS.includes(ev.endWord) ? { endWord: ev.endWord } : {}),
    ...(ev.turnedDown === true ? { turnedDown: true } : {}),
    ...(ev.longSleep === true ? { longSleep: true } : {}),
    ...(word(ev.checkFailure, 40) ? { checkFailure: ev.checkFailure } : {}),
    ...(word(ev.removalRisk, 40) ? { removalRisk: ev.removalRisk } : {}),
    ...(word(ev.ruleTool, 128) ? { ruleTool: ev.ruleTool } : {}),
    ...(ev.rewritten === true ? { rewritten: true } : {}),
    ...(word(ev.runFailure, 500) ? { runFailure: ev.runFailure } : {}),
    ...(word(ev.exitWords, 500) ? { exitWords: ev.exitWords, ...(word(ev.exitMeaning, 500) ? { exitMeaning: ev.exitMeaning } : {}) } : {}),
  };
}
/* What can refuse a call without asking the user, as Claude Code's engine names it (toolResult `refusedBy`). */
const REFUSERS = Object.freeze(['rule', 'hook', 'auto_mode', 'dont_ask']);

/* ---------- state helpers ---------- */

function timeOf(s, at, now) {
  if (typeof at === 'number' && isFinite(at)) return at;
  if (typeof now === 'number' && isFinite(now)) return now;
  return s.lastAt || 0;
}

let building = null;

/* Runs `fn` on `s` with its items copied once into `building`. The states in between are thrown away, so none is
   ever compared with another, and copying the list for every event would take quadratic time. */
function inBatch(s, fn) {
  const outer = building;
  building = s.items.slice();
  try { return fn({ ...s, items: building }); } finally { building = outer; }
}

/* The line over the first row after steps the page left out (case 'stepsLeftOut'), as Claude Code's panel words it. */
const OLDER_STEPS = 'Older steps are not shown';

function append(s, item) {
  /* After steps the page left out the next row starts anew, and the first such place in the view gets its line, over
     the next row that is not a turn's figures, which the page draws on the turn's last row. */
  if (s.stepsCut) s = { ...s, stepsCut: false };
  if (s.stepsNote && item.kind !== 'figures') {
    s = { ...s, stepsNote: false, stepsNoted: true };
    s = addItem(s, { kind: 'notice', level: 'info', turn: item.turn == null ? null : item.turn, at: item.at, text: OLDER_STEPS, olderSteps: true }).s;
  }
  return addItem(s, item);
}
function addItem(s, item) {
  const seq = s.seq + 1;
  const id = `i${seq}`;
  if (s.items === building) {
    building.push({ id, ...item });
    return { s: { ...s, seq }, id };
  }
  return { s: { ...s, seq, items: [...s.items, { id, ...item }] }, id };
}

function indexOf(id) {
  return Number(String(id).slice(1)) - 1;
}

/* The latest item that `ok` accepts, or undefined. */
function lastItem(s, ok) {
  for (let i = s.items.length - 1; i >= 0; i--) if (ok(s.items[i])) return s.items[i];
  return undefined;
}

function replace(s, id, patch) {
  const i = indexOf(id);
  const old = s.items[i];
  if (!old) return s;
  if (s.items === building) {
    building[i] = { ...old, ...patch };
    return s;
  }
  const items = s.items.slice();
  items[i] = { ...old, ...patch };
  return { ...s, items };
}

/* The kinds of item a turn waits on the user for while they are open. */
const WAIT_KINDS = new Set(['question', 'permission', 'dialog']);
/*
 * The running turn's waits for the user, from the times of its requests (each one's `at`, and its `settledAt` once it
 * settled after waiting): { ms, since }, the time of the waits that are over, where two overlapped counted once, and
 * since when it waits now, null while it does not. A question it answers by itself (`blocking` false) is a wait too, until it is settled;
 * one read back from a stopped program's transcript (`earlier`), which no program waits on, is none. The
 * times are the events' own, so a page drawn again from the conversation's events, however much later, gets the same
 * figures; the working line counts the turn's time without them (media/chat.js turnWorked), as the Claude Code panel's
 * new look does.
 */
function turnWaits(s) {
  if (!s.turn) return { ms: 0, since: null };
  const open = new Set(waitingIds(s));
  const from = Number(s.turn.startedAt) || 0;
  const spans = [];
  for (let i = s.items.length - 1; i >= 0; i--) {
    const it = s.items[i];
    if (!it) continue;
    if (it.turn !== s.turn.id) { if (Number(it.at) < from) break; continue; }
    if (!WAIT_KINDS.has(it.kind) || it.earlier === true || !(Number(it.at) > 0)) continue;
    if (open.has(it.id)) spans.push([Number(it.at), Infinity]);
    else if (Number(it.settledAt) >= Number(it.at)) spans.push([Number(it.at), Number(it.settledAt)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let ms = 0;
  let cur = null;
  for (const [a, b] of spans) {
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b);
    else { if (cur) ms += cur[1] - cur[0]; cur = [a, b]; }
  }
  if (cur && cur[1] !== Infinity) ms += cur[1] - cur[0];
  return { ms, since: cur && cur[1] === Infinity ? cur[0] : null };
}

function statusOf(s) {
  if (waitingIds(s).length) return 'waiting';
  return s.turn ? 'working' : 'idle';
}

/* The items of the open requests the conversation waits on. A question the agent answers by itself when nobody does
   (`blocking` false, as Codex asks some) waits on the user as any other until it is answered or the agent answers it,
   as Codex's page says Waiting for your answer while any question is open. One read back from a stopped program's
   transcript (`earlier`, a Claude Code question its program was stopped before it had an answer) is open and can be
   answered, but no program waits on it: the conversation does not wait. */
function waitingIds(s) {
  return Object.values(s.pending).filter((id) => (s.items[indexOf(id)] || {}).earlier !== true);
}

/* Questions an agent puts in its reply for the user's next message to answer: an `other` row of kind agentMessage, as
   Codex's asynchronous questions come (src/engines/codex/native.js), which media/asks.js draws as a question card. The
   user's next message marks each one still open `answered`, with that message as `answerText`; while the turn that
   asked runs, only a message that answers them (`reply`, its questionReply) does, as on Codex's page, where a message
   written meanwhile leaves the card open. */
const ASK_KIND = 'agentMessage';
function askIds(s) {
  return Object.values(s.others || {}).filter((id) => { const it = s.items[indexOf(id)]; return it && it.kind === 'other' && it.otherKind === ASK_KIND; });
}
const openAsks = (s) => askIds(s).filter((id) => s.items[indexOf(id)].answered !== true).length;
function answerAsks(s, text, at, reply = false) {
  for (const id of askIds(s)) {
    const it = s.items[indexOf(id)];
    if (it.answered === true || (!reply && s.turn && it.turn === s.turn.id)) continue;
    s = replace(s, id, { answered: true, answerText: clip(text, 4000), answeredAt: at });
  }
  return s;
}

/* A Codex message's answers to the model's questions ([{ question, answer }], src/engines/contract.js), or null. */
function questionReplyOf(ev) {
  const list = Array.isArray(ev.questionReply) ? ev.questionReply.slice(0, 20).filter((a) => a && typeof a === 'object' && typeof a.answer === 'string') : [];
  return list.length ? list.map((a) => ({ question: clip(String(a.question || ''), 2000), answer: clip(a.answer, 4000) })) : null;
}

/* What a question event says of how it waits (src/engines/contract.js): `blocking: false`, with `autoResolveMs` when
   the agent gives it, for one it answers by itself; `approval: { tool? }` for one that asks to approve a tool's call,
   `tool` as `mcp__<server>__<tool>`; `server`, the MCP server whose form it is, with `serverTitle`, the title it gives
   itself, when known; `grant`, from Claude Code, for one whose card offers a second answer under Submit answer, as a
   permission request's card offers one ({ allowSession?, places? }). An ordinary question carries none. */
function questionWait(ev) {
  const out = {};
  if (ev.blocking === false) {
    out.blocking = false;
    const ms = Number(ev.autoResolveMs);
    if (Number.isFinite(ms) && ms > 0) out.autoResolveMs = ms;
  }
  /* `earlier`: read back from a stopped program's transcript, which no program waits on (waitingIds). */
  if (ev.earlier === true) out.earlier = true;
  if (ev.approval && typeof ev.approval === 'object') {
    out.approval = typeof ev.approval.tool === 'string' && ev.approval.tool ? { tool: ev.approval.tool.slice(0, 300) } : {};
  }
  if (typeof ev.server === 'string' && ev.server.trim()) out.server = ev.server.trim().slice(0, 200);
  if (out.server && typeof ev.serverTitle === 'string' && ev.serverTitle.trim()) out.serverTitle = ev.serverTitle.trim().slice(0, 200);
  /* `source`: the request of Codex's program the question came from, 'requestUserInput' or 'elicitation' (an MCP
     server's form), which picks its chime (chimeOf). */
  if (ev.source === 'requestUserInput' || ev.source === 'elicitation') out.source = ev.source;
  const g = ev.grant && typeof ev.grant === 'object' && !Array.isArray(ev.grant) && !ev.settled ? ev.grant : null;
  if (g) {
    out.grant = {
      ...(g.allowSession && typeof g.allowSession === 'object' && !Array.isArray(g.allowSession) ? { allowSession: g.allowSession } : {}),
      ...(Array.isArray(g.places) ? { places: g.places.filter((x) => x && typeof x === 'object') } : {}),
    };
  }
  return out;
}

/* A question of Codex's model (request_user_input) comes as a request alone: Codex gives no call for it, where Claude
   Code's question is the request of an AskUserQuestion call, whose row the Claude Code panel keeps in the log while the
   question waits ("Question", the ringed dot) and puts the answered question in the place of. Such a question gets that
   call here (askCall), named after Codex's tool, and the page draws the two as it draws Claude Code's. A replay gives
   those questions settled and without a `source` (src/engines/codex/mapper.js historyEvents), as it gives no other. A
   question Codex asks to approve an MCP tool's call (`approval`) is about that tool's call instead, and gets none. */
const ASK_CALL = 'request_user_input';
function asksAlone(s, ev) {
  const asked = ev.source === 'requestUserInput' || (ev.source == null && !!ev.settled);
  return s.engine === 'codex' && asked && !(ev.approval && typeof ev.approval === 'object');
}
/* The call of such a question, as a call of the turn comes (case 'toolCall'): its time the question's, its id the
   request's item when Codex names one, the figures a call takes. A question that comes settled (a replay's) has its
   call settled with it and without an end, which the questionSettled the replay gives after it brings. Returns
   { s, id }. */
function askCall(s, ev, at, settled) {
  const toolId = typeof ev.toolId === 'string' && ev.toolId ? ev.toolId : `ask:${String(ev.requestId || '')}`;
  const figures = callFigures(s);
  const r = append(s, {
    kind: 'tool', turn: s.turn.id, at, toolId, name: ASK_CALL, summary: '', input: '',
    state: settled ? (settled === 'answered' ? 'done' : 'error') : 'running', result: '', doneAt: null,
    ...(figures.callFigures ? { callFigures: figures.callFigures } : {}),
    ...(subagentOf(ev) ? { subagent: subagentOf(ev) } : {}),
  });
  return { s: { ...r.s, turn: { ...r.s.turn, tools: { ...r.s.turn.tools, [toolId]: r.id }, sinceUsage: [...(r.s.turn.sinceUsage || []), r.id] } }, id: r.id };
}
/* Question `itemId` settled at `at`: the call askCall made for it ends there, done when it was answered (`accepted`),
   else failed, as a Claude Code question's call ends with its result, and the question's row runs to that time; a
   replayed question's call, settled already, takes only that end. A settling no later than the question says nothing
   of when it was answered (a page drawn again from events kept without a time of their own gives each the time of the
   event before it: src/host/history.js historyFor), and the row is left without an end. */
function endAskCall(s, itemId, accepted, at) {
  const q = s.items[indexOf(itemId)];
  const callId = s.engine === 'codex' && q && q.toolId ? toolItemOf(s, q.toolId) : null;
  const call = callId ? s.items[indexOf(callId)] : null;
  if (!call || call.name !== ASK_CALL || call.questionItem !== itemId || (call.state !== 'running' && call.doneAt != null)) return s;
  const end = Number(at) > Number(q.at) ? at : null;
  s = replace(s, callId, { state: accepted ? 'done' : 'error', doneAt: end });
  return end ? replace(s, itemId, { doneAt: end }) : s;
}

function settle(s) {
  return { ...s, status: statusOf(s) };
}

function startTurn(s, id, at, effort) {
  const model = s.model;
  return settle({
    ...s,
    retry: null,
    lastAt: at,
    turn: {
      id: id || `t${s.seq + 1}`,
      startedAt: at,
      effort: typeof effort === 'string' ? effort : '',
      modelId: model ? model.id : '',
      contextWindow: model ? model.contextWindow || 0 : 0,
      windowGuessed: !!model && model.contextWindow > 0 && !model.windowFromUsage && listGuessed(s),
      tools: {},
      others: [],
      costUsd: 0,
      costKnown: false,
      contextUsed: null,
    },
  });
}

function ensureTurn(s, at) {
  if (s.turn) return s;
  const loose = s.loose;
  return loose ? takeLoose({ ...startTurn(s, null, at), turnBy: '' }, loose) : startTurn(s, null, at);
}

/* The turn a request (a permission, a question, a dialog) belongs to: the one in progress, which it starts when none
   has. A Claude Code request that comes while no turn runs, as one before the conversation's first message or a
   background subagent's once its turn is over, starts none: the Claude Code panel keeps its requests out of its
   messages and is not busy while one waits on its own (runs()). Its item has no turn. So does a request a sub-agent
   sends (`ev.subagent`, a Codex sub-agent's once the turn that started it is over): the sub-agent's own turn asks, and
   no turn of the conversation's starts or ends for it, as on Codex's page, where the latest turn stays the one that
   started the sub-agent and the conversation runs nothing. */
function askTurn(s, at, ev) {
  return !s.turn && (s.engine === 'claude' || subagentOf(ev)) ? s : ensureTurn(s, at);
}

/* Whether conversation `s` runs: a turn, or a message on its way to a Claude Code program, which counts from the
   moment the page sends it (head().sending). A Claude Code request that waits while neither does leaves the
   conversation waiting for the user (`status` 'waiting') but not running, as the Claude Code panel is not loading
   then: its message box sends rather than queues, and no turn is there to stop. Any other conversation runs while its
   status is not 'idle'. */
function runs(s) {
  if (!s) return false;
  if (s.engine !== 'claude') return s.status !== 'idle';
  return !!s.turn || (s.sending || []).length > 0;
}

/* Moves the items that came before the turn in progress began into it, and takes whose turn it is from them. */
function takeLoose(s, loose) {
  if (!loose) return s;
  s = { ...s, loose: null, turnBy: loose.by };
  for (const id of loose.ids) s = replace(s, id, { turn: s.turn.id });
  return s;
}

/* A reply that is only a dash or [[quiet]], or empty: the answer a supervisor gives a notice that needs nothing from the
   user. */
const QUIET = /^\s*(?:[-\u2013\u2014\u00b7\u2022]|\[\[quiet\]\])?\s*$/;

/* Text and reasoning deltas extend the last item when it is the same kind in the same turn, and for text the same
   `phase`, unless the two name different replies of the model (replyId). A text item that holds a quiet reply carries
   `quiet: true`, and the page hides it. A text item a textEnd marked `ended` is being written again once a delta
   extends it. */
/* A thinking block without words shows as a row from this long on, as the Claude Code panel's new look draws one. */
const THOUGHT_SHOWN_MS = 10000;

function addDelta(s, kind, delta, at, phase = '', replyId = '') {
  if (!delta) return s;
  s = ensureTurn(s, at);
  const last = s.items[s.items.length - 1];
  const quiet = (text, was) => (kind !== 'text' ? {} : QUIET.test(text) ? { quiet: true } : was && was.quiet ? { quiet: false } : {});
  const sameReply = !replyId || !last || !last.replyId || last.replyId === replyId;
  if (last && last.kind === kind && last.turn === s.turn.id && (last.phase || '') === phase && !last.closed && sameReply && !s.stepsCut) {
    return replace(s, last.id, { text: last.text + delta, ...quiet(last.text + delta, last), ...(last.ended ? { ended: false } : {}) });
  }
  /* A reply after one a hook closed (wentOn) starts without the blank line the agent put between its two messages. */
  const text = last && last.closed && last.turn === s.turn.id && !s.stepsCut ? delta.replace(/^\n+/, '') : delta;
  if (!text) return s;
  return append(s, { kind, turn: s.turn.id, at, text, ...quiet(text, null), ...(phase ? { phase } : {}), ...(replyId ? { replyId } : {}) }).s;
}
/* The model's reply an event names (src/engines/contract.js replyId), '' for none. */
const replyIdOf = (ev) => (typeof ev.replyId === 'string' && ev.replyId ? ev.replyId.slice(0, 200) : '');
/* The thought with words that `ev`, a reasoning event without words that the whole block of a thought whose words
   streamed brings, tells about: the latest of the turn in progress of the reply `ev` names, which the words the same
   message streamed after it may follow by then; without a reply, the last row when it is a thought of the turn. */
function streamedThought(s, ev) {
  if (!s.turn) return null;
  const reply = replyIdOf(ev);
  const last = s.items[s.items.length - 1];
  if (!reply) return last && last.kind === 'reasoning' && last.turn === s.turn.id && last.text ? last : null;
  return lastItem(s, (it) => it.kind === 'reasoning' && it.turn === s.turn.id && it.replyId === reply && !!it.text) || null;
}
/* A Stop hook sent the agent on after its reply (a synthetic userMessage with `hook: true` and origin 'stop-hook'):
   what it says next is another reply, and the hook's words are not drawn. */
function hookWentOn(s, at) {
  const last = s.items[s.items.length - 1];
  if (s.turn && last && last.kind === 'text' && last.turn === s.turn.id) s = replace(s, last.id, { closed: true });
  return { ...s, lastAt: at };
}
/* What Codex calls a text's part of its reply (src/engines/contract.js text `phase`): 'commentary' for its narration
   between tool calls, 'final_answer' for the answer; '' when the agent does not say. */
const PHASES = new Set(['commentary', 'partial_answer', 'final_answer']);
const phaseOf = (ev) => (PHASES.has(ev.phase) ? ev.phase : '');

/* Whether the user answered Deny on the permission request the call asked (an OpenCode call's card). */
function deniedOnCard(s, callId) {
  const asked = lastItem(s, (it) => it.kind === 'permission' && it.toolItem === callId);
  return !!asked && asked.decision === 'deny';
}

/* Clears `permissionItem` on the call that asked, if it still names this request. */
function unwait(s, permissionId) {
  const req = s.items[indexOf(permissionId)];
  const callId = req && req.toolItem;
  const call = callId ? s.items[indexOf(callId)] : null;
  return call && call.permissionItem === permissionId ? replace(s, callId, { permissionItem: null }) : s;
}

function rememberDiff(s, requestId, diff) {
  const diffs = { ...s.diffs, [requestId]: diff };
  const diffOrder = [...s.diffOrder, requestId];
  while (diffOrder.length > 20) delete diffs[diffOrder.shift()];
  return { ...s, diffs, diffOrder };
}

/* Whether turn `id` ended with quiet replies only: some text after its last tool call or other work, all of it quiet, and
   nothing in the turn that asked the user (thinking, notices and the user's own messages aside).
   A supervisor that read a notice with a tool call and then answered with a dash has nothing to show. */
const WORK = new Set(['tool', 'subagent', 'other']);
const ASKED = new Set(['question', 'permission']);
function quietTurn(s, id) {
  let quiet = false;
  let loud = false;
  for (const it of s.items) {
    if (!it || it.turn !== id) continue;
    if (ASKED.has(it.kind)) return false;
    if (WORK.has(it.kind)) { quiet = false; loud = false; } else if (it.kind === 'text') { if (it.quiet === true && !loud) quiet = true; else { quiet = false; loud = true; } }
  }
  return quiet;
}
/* The tool calls and other work of quiet turn `id` before its quiet reply carry `quietTurn`, and the page hides them
   with the reply. Its text before them shows. */
function hushTurn(s, id) {
  for (const it of s.items) {
    if (it && it.turn === id && WORK.has(it.kind) && it.quietTurn !== true) s = replace(s, it.id, { quietTurn: true });
  }
  return s;
}

/*
 * Agent Tower's notices to a supervisor that it answered with quiet replies only, turn after turn, fold into one block
 * on the page ("N updates"). A turn counts when it ended quiet (quietTurn), holds at least one of Agent Tower's notices
 * (an aside whose label is TOWER_LABEL's, as chat.js TOWER_NOTICE reads it) and, besides its thinking, its hushed work
 * and its quiet replies, nothing else: no message of anyone's, no other line, no reply with words. Such a turn's
 * notices and thinking carry `foldIn`, the id of the first notice of the run they are in; the figures of the turn carry
 * `foldRun` { lead, n }, by which the next such turn, when nothing shown comes between the two, joins the run; and from
 * the second turn of a run on, the run's first notice carries `foldCount`, the number of its turns. A turn alone is
 * drawn as before. A turn that says anything, or anything else between two turns, starts the next run anew.
 */
const TOWER_LABEL = /^(?:Supervisor|Steward) notice from /;
function foldNotices(s, id) {
  let first = -1;
  const rows = [];
  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    if (!it || it.turn !== id) continue;
    if (first < 0) first = i;
    if (it.hidden === true) continue;
    if (it.kind === 'aside') { if (it.system !== true || !TOWER_LABEL.test(String(it.label || ''))) return { s, run: null }; rows.push(it); }
    else if (it.kind === 'reasoning') rows.push(it);
    else if (it.kind === 'text') { if (it.quiet !== true) return { s, run: null }; }
    else if (!WORK.has(it.kind)) return { s, run: null };
  }
  const notices = rows.filter((it) => it.kind === 'aside');
  if (!notices.length) return { s, run: null };
  let prev = null;
  for (let i = first - 1; i >= 0 && !prev; i--) if (s.items[i] && s.items[i].hidden !== true) prev = s.items[i];
  const joins = !!prev && prev.kind === 'figures' && !!prev.foldRun && typeof prev.foldRun.lead === 'string';
  const run = joins ? { lead: prev.foldRun.lead, n: (Number(prev.foldRun.n) || 1) + 1 } : { lead: notices[0].id, n: 1 };
  for (const it of rows) if (it.foldIn !== run.lead) s = replace(s, it.id, { foldIn: run.lead });
  if (run.n >= 2) s = replace(s, run.lead, { foldCount: run.n });
  return { s, run };
}

/*
 * The time a turn's duration counts from on a Claude Code or OpenCode page: the time of the turn's latest message at
 * or before `end`, as its row shows it, which is where each of the turn's rows counts its delay from (chat.js delayIn).
 * A Claude Code message shows the time the program recorded it at once the program says so (userMessageTime), which a
 * slow start puts seconds after the moment the turn began here; a conversation drawn again from its transcript begins
 * the turn at that recorded time, so the duration reads the same before and after. A turn no message of its own began,
 * and a Codex turn, count from when it began.
 */
function turnFrom(s, turn, end) {
  if (s.engine === 'codex') return turn.startedAt;
  for (let i = s.items.length - 1; i >= 0; i--) {
    const it = s.items[i];
    if (!it) continue;
    if (it.kind === 'figures' && it.turn !== turn.id) break;
    if (it.kind === 'user' && it.turn === turn.id && it.at > 0 && it.at <= end) return it.at;
  }
  return turn.startedAt;
}

/* The id of the last shown row of turn `turn` when that row is a reply whose whole text is `words`, the error the turn
   ends with: a failed model call's words that the agent's program gave as an ordinary reply rather than marking them as
   a failure (src/engines/claude/mapper.js failedCall()), and that the failed row added at the turn's end says again; ''
   for none. */
function echoedReply(s, turn, words) {
  const said = String(words || '').trim();
  if (!said) return '';
  for (let i = s.items.length - 1; i >= 0; i--) {
    const it = s.items[i];
    if (!it || it.turn !== turn.id || it.hidden === true || it.quiet === true) continue;
    return it.kind === 'text' && String(it.text || '').trim() === said ? it.id : '';
  }
  return '';
}

function endTurn(s, ev, at) {
  const turn = s.turn;
  for (const toolItemId of Object.values(turn.tools)) {
    const item = s.items[indexOf(toolItemId)];
    /* A command the agent left running past the turn's end keeps running until its result comes, and so does a call
       of a subagent that has not ended (OpenCode runs subagents in the background, past the turn that started them). */
    const left = item && item.toolId && s.background[item.toolId];
    const sub = item && item.subagent ? s.children[item.subagent.childId] : null;
    if (item && item.state === 'running' && !(left && left.status === 'running') && !(item.subagent && (!sub || sub.status === 'running'))) {
      s = replace(s, toolItemId, { state: 'aborted', doneAt: at });
    }
    /* What a call's tool said of its work goes with its turn, which can end before the call's result comes, as
       Codex's MCP calls of an interrupted turn do (case 'toolProgress'). */
    if (item && item.progress) s = replace(s, toolItemId, { progress: null });
  }
  const stopped = ev.reason === 'aborted' || ev.reason === 'error';
  for (const otherId of turn.others || []) {
    const item = s.items[indexOf(otherId)];
    if (item && item.state === 'running') s = replace(s, otherId, { state: stopped ? 'aborted' : 'done', doneAt: at });
  }
  /* A request of a sub-agent's that outlives the turn (outlivesTurn) waits on. */
  const kept = {};
  for (const [requestId, itemId] of Object.entries(s.pending)) {
    if (outlivesTurn(s, s.items[indexOf(itemId)])) { kept[requestId] = itemId; continue; }
    s = replace(unwait(s, itemId), itemId, { decision: 'cancelled' });
  }
  s = { ...s, pending: kept };
  /* A message the turn ended without giving back stays as it was sent. */
  for (const m of s.sending || []) s = replace(s, m.id, { sending: false });
  if (s.sending && s.sending.length) s = { ...s, sending: [] };
  const exit = ev.reason === 'error' ? exitOf(ev.error, s.engine) : null;
  if (exit) {
    s = { ...s, exited: { at, turn: turn.id, ...exit } };
    /* And the reply it cut short ends in a grey line saying so, which stays once the box has gone (cutWords). */
    s = append(s, { kind: 'notice', turn: turn.id, at, level: 'info', text: cutWords(s, turn.id, exit), cut: true }).s;
  } else if (!endsWithNotice(ev, s.engine)) {
    /* A Codex turn stopped for a safety reason: its page tells of it by the banner over the message box, with no row in
       the log, as Codex's page does (src/engines/codex/mapper.js errorOf); and a turn that ended as it should, or that
       you stopped on a page that ends it with its own Interrupted row, has no notice either. */
  } else if (ev.reason === 'error') {
    /* Codex's page tells of its usage limit as information, not as an error. `turnError`: an error's notice has Copy
       error, Try again and Show logs drawn under it, as the Claude Code panel does. A failure because the server was
       busy (the error's `busy`, which Codex's engine sets) is of kind serverBusy, under which Codex's page offers Retry. */
    const atLimit = !!ev.error && ev.error.kind === 'usageLimit';
    const limit = atLimit && s.engine === 'codex';
    const busy = !limit && !!ev.error && ev.error.busy === true;
    /* `cause`: the error's kind on a Claude Code or OpenCode conversation, by which its page offers Switch model or Try
       again under the error, as the Claude Code panel's new look does (chat.js P.errorWays). A turn stopped at a limit of
       the account's on any other page than Codex's is a failed row marked `limit`, which the page draws with a dot in the
       warning colour, as the panel draws a reply that stopped at a limit; its cause is given where the agent's own
       interface points to another model at a limit (SWITCH_AT_LIMIT), and the Claude Code panel offers no way on. */
    const cause = s.engine !== 'codex' && ev.error && typeof ev.error.kind === 'string' && (!atLimit || SWITCH_AT_LIMIT.has(s.engine)) ? { cause: ev.error.kind } : {};
    /* An error that says the agent's program is not installed (its `notInstalled`, or its kind), on every agent's page:
       the row carries `notInstalled` and the error's `engine`, by which the page offers to install it. */
    const missing = !!ev.error && typeof ev.error === 'object' && (ev.error.notInstalled === true || ev.error.kind === 'notInstalled')
      ? { notInstalled: true, ...(typeof ev.error.engine === 'string' && ev.error.engine ? { engine: ev.error.engine } : {}) } : {};
    /* A Codex turn refused for want of a sign-in (Codex's `unauthorized`) is of kind auth, under which Codex's page
       says so and offers Sign in. */
    const auth = !limit && !busy && s.engine === 'codex' && !!ev.error && ev.error.kind === 'auth';
    /* A last reply that only repeats the error is not drawn, so that the error shows once, in the failed row, as in the
       Claude Code panel (echoedReply). */
    const echo = echoedReply(s, turn, ev.error && typeof ev.error === 'object' ? ev.error.message : ev.error);
    if (echo) s = replace(s, echo, { hidden: true });
    s = append(s, { kind: 'notice', turn: turn.id, at, level: limit ? 'info' : 'error', text: errorText(ev.error, s.engine),
      ...(limit ? { errorKind: 'usageLimit' } : { turnError: true, ...(atLimit ? { limit: true } : {}), ...(busy ? { errorKind: 'serverBusy' } : auth ? { errorKind: 'auth' } : {}), ...cause, ...missing,
        ...(installOf(ev.error) ? { install: installOf(ev.error) } : {}) }) }).s;
  } else {
    const [level, text] = END_NOTICES[ev.reason];
    s = append(s, { kind: 'notice', turn: turn.id, at, level, text }).s;
  }
  /* A Claude Code turn with no usage of its own, such as one run in a terminal between turns of the record, takes
     neither the context nor the cost of the turns before it. */
  const own = s.engine !== 'claude' || turn.contextUsed != null;
  const used = turn.contextUsed != null ? turn.contextUsed : own ? s.contextUsed : 0;
  const figures = {
    /* An engine that measured the turn (Codex's Turn.durationMs) says so; its start and end may be whole seconds. */
    durationMs: Number.isFinite(ev.durationMs) && ev.durationMs >= 0 ? ev.durationMs : Math.max(0, at - turnFrom(s, turn, at)),
    contextUsed: used || 0,
    contextWindow: shareWindow(s, turn),
    contextPct: contextPct(used, shareWindow(s, turn)),
    turnCostUsd: turn.costKnown ? turn.costUsd : null,
    costUsd: s.costKnown && own ? s.costUsd : null,
    /* The model the reply came from (figureModel), where the agent says; else the one the turn started with. */
    model: figureModel(turn.replyModel || turn.modelId, s.engine, s.pickResolved),
    modelId: turn.replyModel || turn.modelId,
    /* The effort the reply ran at, where the engine says (Claude Code's turnEnd `effort`); else the one the turn started with. */
    effort: (typeof ev.effort === 'string' && ev.effort.trim() ? oneLine(ev.effort.trim(), 40) : '') || turn.effort || '',
    ...(turn.fast === true ? { fast: true } : {}),
    reason: ev.reason || 'endTurn',
    ...(turn.mode ? { mode: turn.mode } : {}),
    /* A failure Codex's page offers to resume (the error's `resumable`, which Codex's engine sets), for its Resume. */
    ...(ev.reason === 'error' && ev.error && ev.error.resumable === true ? { resumable: true } : {}),
  };
  figures.showsDuration = showsDuration(figures, s.engine);
  figures.text = figuresText(figures, s.engine);
  if (quietTurn(s, turn.id)) {
    figures.quiet = true;
    s = hushTurn(s, turn.id);
    const folded = foldNotices(s, turn.id);
    s = folded.s;
    if (folded.run) figures.foldRun = folded.run;
  }
  const hookRuns = hookRunsOf(ev.hookRuns);
  if (hookRuns.length) figures.hookRuns = hookRuns;
  s = append(s, { kind: 'figures', turn: turn.id, at, ...figures }).s;
  return markAchieved(settle({ ...s, turn: null, retry: null, lastAt: at }));
}

/*
 * A Codex goal achieved (a `goal` event's `achieved`, src/engines/contract.js Achievement): the figures of the turn it
 * names carry `goalAchieved`, the seconds Codex counted for the goal, for the page's "Goal achieved in <time>" under
 * that turn's reply, as Codex's panel writes it. With no turn named, the turn running when it was marked, else the last
 * that began before then and ended, as Codex's panel picks it. Only the goal achieved last is shown, and only until the
 * conversation hears of a goal that is not complete (a new one set, or one paused or resumed), as Codex's panel keeps
 * the label; clearing a goal leaves the label in place.
 */
function noteAchieved(s, goal, a, at) {
  if (goal && typeof goal === 'object' && typeof goal.status === 'string' && goal.status && goal.status !== 'complete') return dropAchieved(s);
  if (!a || typeof a !== 'object') return s;
  const when = Number(a.at) > 0 ? Number(a.at) : at;
  const named = typeof a.turnId === 'string' && a.turnId ? a.turnId.slice(0, 200) : '';
  const turnId = named || (s.turn && s.turn.startedAt <= when ? s.turn.id : '');
  return markAchieved({ ...s, achieved: { turnId, at: when, seconds: Math.max(0, Math.round(Number(a.timeUsedSeconds) || 0)) } });
}
function markAchieved(s) {
  const a = s.achieved;
  if (!a) return s;
  const target = lastItem(s, (it) => it.kind === 'figures' && (a.turnId ? it.turn === a.turnId : it.at - (it.durationMs || 0) <= a.at));
  for (const it of s.items.filter((x) => x.kind === 'figures' && x.goalAchieved != null && x !== target)) s = replace(s, it.id, { goalAchieved: null });
  if (target && target.goalAchieved !== a.seconds) s = replace(s, target.id, { goalAchieved: a.seconds });
  return s;
}
function dropAchieved(s) {
  if (!s.achieved) return s;
  s = { ...s, achieved: null };
  for (const it of s.items.filter((x) => x.kind === 'figures' && x.goalAchieved != null)) s = replace(s, it.id, { goalAchieved: null });
  return s;
}

/* The row of a call that runs on in the background (`background` event `id`). A replayed turn ends before the engine
   says its command still runs, and that end marked the row stopped. The same happens in a live turn when the engine
   learns only after the turn is over that its command runs on (a Codex command not of its unified exec, which Codex
   lists then). The row runs again until its result comes, with what it printed so far, since a stopped row's result
   is only that. One that ends with no result coming, as when the agent's program exits, is drawn as ended. The row
   keeps how its command ended (`backgroundOutcome`, the `outcome` of an end that says it) until the command runs
   again. */
function leftRunning(s, id, status, at, outcome) {
  const itemId = toolItemOf(s, id);
  const item = itemId ? s.items[indexOf(itemId)] : null;
  if (!item || item.kind !== 'tool') return s;
  const ended = status === 'running' ? (item.backgroundOutcome ? { backgroundOutcome: undefined } : {})
    : outcome && outcome !== item.backgroundOutcome ? { backgroundOutcome: outcome } : {};
  if (status === 'running' && item.state === 'aborted') return replace(s, itemId, { state: 'running', doneAt: null, ...ended });
  if (status === 'done' && item.state === 'running') return replace(s, itemId, { state: 'done', doneAt: at, ...ended });
  return Object.keys(ended).length ? replace(s, itemId, ended) : s;
}

/* What went with a message, with the file's path when the agent gives it, so that its card can open the file or show
   the image, and an image's `url` (Codex's): the image itself as a data: URL, which its card draws, or the web address
   it was sent as, which its card links. An image the agent gives as its `mediaType` and base64 `data` (Claude's) is
   kept as such a data: URL too. A PDF or text file sent with the message (a 'document') is named Document when the
   agent gives it no name. A selection's `startLine` and `endLine` are kept when the agent gives them
   (Claude's, whose card names them as name#from-to), and `opened` for what went with the message from the editor by
   itself; and as `text`, the words of a Pasted text or the text sent for a selection. */
const ATTACHMENT_DATA_MAX = 12e6;
const lineOf = (n) => (Number.isInteger(n) && n > 0 && n < 1e7 ? n : 0);
function urlOf(a) {
  if (a && a.kind === 'image' && typeof a.url !== 'string' && typeof a.data === 'string' && typeof a.mediaType === 'string'
    && /^image\/(?:png|jpeg|gif|webp)$/i.test(a.mediaType) && a.data.length + 40 <= ATTACHMENT_DATA_MAX && /^[A-Za-z0-9+/]+={0,2}$/.test(a.data)) {
    return `data:${a.mediaType.toLowerCase()};base64,${a.data}`;
  }
  const u = a && a.kind === 'image' && typeof a.url === 'string' ? a.url : '';
  if (/^data:image\/[\w.+-]+[;,]/i.test(u)) return u.length <= ATTACHMENT_DATA_MAX ? u : '';
  return /^https?:\/\/\S+$/i.test(u) && u.length <= 4096 ? u : '';
}
function attachmentsOf(list) {
  return (Array.isArray(list) ? list : []).filter((a) => a && typeof a.kind === 'string')
    .map((a) => ({ a, url: urlOf(a) }))
    .map(({ a, url }) => ({ kind: a.kind, name: String(a.name || (a.kind === 'document' ? 'Document' : a.kind)),
      ...(typeof a.path === 'string' && a.path && a.path.length <= 1024 && !/[\0\n]/.test(a.path) ? { path: a.path } : {}),
      ...(url ? { url } : {}),
      ...(a.kind === 'selection' && lineOf(a.startLine) ? { startLine: lineOf(a.startLine), endLine: Math.max(lineOf(a.startLine), lineOf(a.endLine)) } : {}),
      ...(a.opened === true ? { opened: true } : {}),
      /* Kept as `text` for the card to open, where the engine gives it (src/engines/contract.js Attachment). */
      ...((a.kind === 'document' || a.kind === 'selection') && typeof a.text === 'string' && a.text && a.text.length <= ATTACHMENT_DATA_MAX ? { text: a.text } : {}) }));
}

/* What goes with a message the page sends, as its queued row names it until the agent gives the message back
   (ui.queued `attachments`), from the `extra` the conversation is sent (src/ui/chat-panel.js extraOf), an array of
   images or { images, documents, files }: the editor's file or lines that went by themselves first, then the pictures,
   the documents and the files and lines the user added, the order of a held message's chips in Claude Code's panel.
   Each by its kind, its name and where it is, with none of its data: the page draws a picture from the copy it kept
   as it sent it, and the head goes to the page with every update. */
function sentAttachments(extra) {
  const ex = Array.isArray(extra) ? { images: extra } : extra && typeof extra === 'object' ? extra : {};
  const files = (Array.isArray(ex.files) ? ex.files : []).filter((f) => f && typeof f.path === 'string' && f.path);
  const fileOf = (f) => {
    const lines = typeof f.text === 'string' && lineOf(f.startLine) ? { startLine: lineOf(f.startLine), endLine: Math.max(lineOf(f.startLine), lineOf(f.endLine)) } : {};
    return { kind: typeof f.text === 'string' ? 'selection' : 'file', name: String(f.name || f.path.split(/[\\/]/).pop()), path: f.path, ...lines, ...(f.opened === true ? { opened: true } : {}) };
  };
  return attachmentsOf([
    ...files.filter((f) => f.opened === true).map(fileOf),
    ...(Array.isArray(ex.images) ? ex.images : []).filter((i) => i && typeof i === 'object').map((i) => ({ kind: 'image', name: String(i.name || 'image') })),
    ...(Array.isArray(ex.documents) ? ex.documents : []).filter((d) => d && typeof d === 'object').map((d) => ({ kind: 'document', name: String(d.name || 'Document') })),
    ...files.filter((f) => f.opened !== true).map(fileOf),
  ]);
}

/* A connector or plugin Codex suggests (a question's `suggestion`, src/engines/contract.js), its fields checked: the
   page draws the question as a suggestion card. Null for anything else. */
function suggestionOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const str = (x, max = 400) => (typeof x === 'string' ? x.slice(0, max) : '');
  if (!['connector', 'plugin'].includes(v.kind) || !['install', 'enable'].includes(v.action) || !str(v.name)) return null;
  const url = /^https:\/\//i.test(str(v.installUrl, 2000)) ? str(v.installUrl, 2000) : '';
  return { kind: v.kind, action: v.action, id: str(v.id), name: str(v.name, 200), reason: str(v.reason, 2000), ...(url ? { installUrl: url } : {}) };
}

function subagentOf(ev) {
  const a = ev && ev.subagent;
  return a && typeof a.childId === 'string' ? { childId: a.childId, title: String(a.title || '') } : null;
}

/* ---------- subagents ---------- */

/* The input fields a subagent's step keeps for naming its call: the short strings, numbers and flags at the top of the
   input (at most HEAD_FIELDS of them, strings at most HEAD_WORDS long), or null for an input with none. */
const HEAD_FIELDS = 24;
const HEAD_WORDS = 2000;
function headFields(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(input)) {
    if (n >= HEAD_FIELDS) break;
    if ((typeof v === 'string' && v.length <= HEAD_WORDS) || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) { out[k] = v; n++; }
  }
  return n ? out : null;
}

/* The engine marks a step read back from a subagent's transcript `replayed`: a Claude Code page draws the steps of a
   subagent under the row of the call that started it only as they come (media/claude-agent-steps.js), and live text is
   not appended to the text of a replayed step. */
function childStep(c, e, replayed = false, engine = '', came = null) {
  let entries = c.entries.slice();
  const last = entries[entries.length - 1];
  /* A step that begins here keeps when it came and where it comes among the steps of all the conversation's subagents
     (`came`: { at, n }), as a Claude Code page lays a turn's subagents' steps out in the order they came. */
  const mark = { ...(replayed ? { replayed: true } : {}), ...(came ? { at: came.at, n: came.n } : {}) };
  if ((e.type === 'text' || e.type === 'reasoning') && e.delta) {
    const kind = e.type;
    if (last && last.kind === kind && (last.replayed === true) === replayed) entries[entries.length - 1] = { ...last, text: clip(last.text + e.delta, CHILD_TEXT) };
    else entries.push({ kind, text: clip(e.delta, CHILD_TEXT), ...mark });
  } else if (e.type === 'toolCall') {
    /* A Read keeps its file's whole path, so that the agent map's details can link the file by its name. A Claude Code
       call also keeps the short fields of its input (headFields), from which a Claude Code page names the call in those
       details, as the panel does (media/claude-call-head.js). */
    const file = e.name === 'Read' && e.input && typeof e.input.file_path === 'string' ? e.input.file_path.slice(0, 4096) : '';
    const head = engine === 'claude' ? headFields(e.input) : null;
    entries.push({ kind: 'tool', id: e.id, name: e.name || 'tool', summary: summarizeInput(e.name, e.input, engine), state: 'running', result: '', ...(file ? { path: file } : {}),
      ...(head ? { head } : {}), ...mark });
  } else if (e.type === 'toolResult') {
    let i = entries.length - 1;
    while (i >= 0 && !(entries[i].kind === 'tool' && entries[i].id === e.id)) i--;
    /* `end`: how the call ended when it is not Done, in the engine's words (Claude Code's). */
    const patch = { state: e.isError || e.failed === true ? 'error' : 'done', result: clip(e.content, CHILD_TEXT), ...(typeof e.end === 'string' && e.end ? { end: e.end.slice(0, 40) } : {}) };
    if (i >= 0) entries[i] = { ...entries[i], ...patch };
    else entries.push({ kind: 'tool', id: e.id, name: 'tool', summary: '', ...patch, ...mark });
  } else {
    return c;
  }
  let dropped = c.dropped;
  if (entries.length > CHILD_ENTRIES) { dropped += entries.length - CHILD_ENTRIES; entries = entries.slice(-CHILD_ENTRIES); }
  const end = entries[entries.length - 1];
  const lastLine = end.kind === 'tool' ? `${end.name}${end.summary ? ` ${end.summary}` : ''}`
    : String(end.text).split('\n').filter((l) => l.trim()).pop() || '';
  return { ...c, entries, dropped, last: oneLine(lastLine, 160) };
}

/* The running subagent whose own call `toolId` is, as { childId, title }, or null: a request it makes names that call
   (Claude Code's), not the subagent. */
function childAsking(s, toolId) {
  if (typeof toolId !== 'string' || !toolId) return null;
  const c = Object.values(s.children || {}).find((x) => x && x.status === 'running' && x.entries.some((e) => e.kind === 'tool' && e.id === toolId));
  return c ? { childId: c.childId, title: String(c.title || '') } : null;
}

/* Whether request item `it` is a subagent's: one that names its subagent, or one for a call the conversation's log does
   not hold (`forCall`), a subagent's whose step has not come yet. */
function subagentAsk(it) {
  return !!it && (it.kind === 'permission' || it.kind === 'question') && !!(it.subagent || it.forCall);
}

/* Whether request item `it` of conversation `s` outlives the turn it came in, as src/agent-host/journal.js
   requestOutlivesTurn has it for the host: a Claude Code subagent's, which runs on in the background, and Claude Code
   waits for the answer whatever the order it sends the request and the turn's end in; and a Codex sub-agent's, which
   belongs to the sub-agent's own thread and turn, as on Codex's page, so the end of the parent's turn leaves it open.
   An OpenCode subagent's ends with the turn: its engine cancels it then (chat/src/opencode/index.js finish). */
function outlivesTurn(s, it) {
  if (s.engine === 'claude') return subagentAsk(it);
  return s.engine === 'codex' && subagentAsk(it) && !!it.subagent;
}

function toolItemOf(s, toolId) {
  if (!toolId) return null;
  const id = s.turn && s.turn.tools[toolId];
  if (id) return id;
  const found = lastItem(s, (it) => it.kind === 'tool' && it.toolId === toolId);
  return found ? found.id : null;
}

/* `since` is when the subagent was first heard of, `ended` when it first stopped running (0 while it runs). */
/* A subagent as the page draws it. `events` are the changes of its state, [{ status, at }] oldest first, the latest
   CHILD_EVENTS: Codex's page draws a row for each. `tookMs`, where the engine says, is how long its program says it has
   run (Claude Code's progress `durationMs`), which the page writes as the time it took in place of the time between
   `since` and `ended`. */
const CHILD_EVENTS = 20;
function childView(c) {
  return { childId: c.childId, title: c.title, status: c.status, said: c.said || c.status, error: c.error, entries: c.entries, dropped: c.dropped, last: c.last,
    since: c.since || 0, ended: c.ended || 0, events: c.events || [], ...(c.tookMs > 0 ? { tookMs: c.tookMs } : {}) };
}

/* The states a subagent can be told to be in; all but running are ends. Codex's are interrupted, and unavailable for one
   it could not find. */
const CHILD_STATES = Object.freeze(['running', 'done', 'stopped', 'failed', 'interrupted', 'unavailable']);
function onSubagent(s, ev, at) {
  const childId = typeof ev.childId === 'string' ? ev.childId : '';
  if (!childId) return s;
  const before = s.children[childId] || { childId, title: '', status: 'running', error: '', toolId: '', host: null, entries: [], dropped: 0, last: '', since: at };
  /* A message a Codex sub-agent sent (`sent`) is a line of its own, Sent message to <its name>, and leaves the
     sub-agent as it was. */
  if (ev.sent === true) {
    const title = typeof ev.title === 'string' && ev.title ? ev.title : before.title;
    return { ...append(s, { kind: 'subagent', turn: s.turn ? s.turn.id : null, at, childId, title: String(title || ''), said: 'message' }).s, lastAt: at };
  }
  /* A step of its own (`event`) leaves a subagent that has ended as it ended: Claude Code sends the last steps of a
     subagent it stopped after its end. */
  const late = !!ev.event && before.status !== 'running';
  let c = {
    ...before,
    title: typeof ev.title === 'string' && ev.title ? ev.title : before.title,
    status: !late && CHILD_STATES.includes(ev.status) ? ev.status : before.status,
    error: typeof ev.error === 'string' ? ev.error : before.error,
  };
  c.ended = c.status === 'running' ? 0 : before.ended || at;
  /* How long its program says it has run, as the latest progress the engine gives says it (none there: not said). */
  if (ev.progress && typeof ev.progress === 'object') {
    const ms = Number(ev.progress.durationMs);
    c.tookMs = Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0;
  }
  if (!s.children[childId] || c.status !== before.status) c.events = [...(before.events || []), { status: c.status, at }].slice(-CHILD_EVENTS);
  /* `said`: the status its line in the log says. An end the agent's own page draws no line for (`noLine`, a Codex
     sub-agent stopped after its parent's turn was over) leaves it. */
  c.said = ev.noLine ? before.said || before.status : c.status;
  /* The steps the conversation's subagents have had so far, those dropped from the start of their lists too: where a
     step that begins with this event comes among them. */
  const n = Object.values(s.children || {}).reduce((sum, x) => sum + (x && Array.isArray(x.entries) ? x.entries.length + (Number(x.dropped) || 0) : 0), 0);
  if (ev.event && typeof ev.event === 'object') c = childStep(c, ev.event, ev.replayed === true, s.engine, { at, n });
  if (typeof ev.toolId === 'string' && ev.toolId) c.toolId = ev.toolId;
  let host = c.host;
  const hostItem = host ? s.items[indexOf(host)] : null;
  const toolHost = toolItemOf(s, c.toolId);
  /* A subagent already drawn on a card of its own stays there even once its call is known. */
  if (toolHost && toolHost !== host && (!hostItem || hostItem.kind === 'tool')) {
    if (hostItem) s = replace(s, host, { child: null });
    host = toolHost;
  }
  if (!host) {
    const r = append(s, { kind: 'subagent', turn: s.turn ? s.turn.id : null, at, ...childView(c) });
    s = r.s;
    host = r.id;
  } else {
    const item = s.items[indexOf(host)];
    s = replace(s, host, item && item.kind === 'tool' ? { child: childView(c) } : childView(c));
  }
  c.host = host;
  /* A request that came for this call before its step did is this subagent's. */
  const step = ev.event && ev.event.type === 'toolCall' && typeof ev.event.id === 'string' ? ev.event.id : '';
  for (const id of step ? Object.values(s.pending) : []) {
    const it = s.items[indexOf(id)];
    if (it && it.forCall === step && !it.subagent) s = replace(s, id, { subagent: { childId, title: String(c.title || '') } });
  }
  /* Its calls drawn in the conversation (OpenCode's, for a permission it asked) that still run end with it. */
  if (c.status !== 'running' && before.status === 'running') {
    const open = s.items.filter((it) => it.kind === 'tool' && it.state === 'running' && it.subagent && it.subagent.childId === childId).map((it) => it.id);
    for (const id of open) s = replace(s, id, { state: c.status === 'done' ? 'done' : 'aborted', doneAt: at });
  }
  return { ...s, children: { ...s.children, [childId]: c }, lastAt: at };
}

/* ---------- what an edit changed, a todo list, a file ---------- */

/* A tool row shows at most DIFF_ROWS rows of a change, each line clipped to DIFF_LINE characters; unchanged runs keep
   DIFF_CONTEXT lines on each side of a change. Two texts are compared line by line only up to DIFF_CELLS line pairs
   between their first and last difference; beyond that the old lines are all shown removed and the new ones added.
   A Claude Code page cuts each line itself, as Claude Code's panel does (media/claude-line-cut.js capped), and is
   given DIFF_LINE_CLAUDE characters of it, the row's `gone` counting those left off its end. */
const DIFF_ROWS = 160;
const DIFF_LINE = 400;
const DIFF_LINE_CLAUDE = 4000;
const DIFF_CONTEXT = 3;
const DIFF_CELLS = 400000;

function textLines(s) {
  const t = String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  if (!t) return [];
  const lines = t.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/* Rows { k: ' ' | '-' | '+', t, o?, n? } turning lines `a` into `b`; o and n are 1-based line numbers in each. The rows
   have `rough` set when the lines between the first and last difference were too many to compare and some line is on
   both sides there: some of the lines shown removed and added may then be unchanged. */
function lineOps(a, b) {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const A = a.slice(p, a.length - q);
  const B = b.slice(p, b.length - q);
  const out = [];
  let o = 1;
  let n = 1;
  const same = (t) => out.push({ k: ' ', t, o: o++, n: n++ });
  const del = (t) => out.push({ k: '-', t, o: o++ });
  const add = (t) => out.push({ k: '+', t, n: n++ });
  for (let i = 0; i < p; i++) same(a[i]);
  if (A.length && B.length && A.length * B.length <= DIFF_CELLS) {
    const w = B.length + 1;
    const L = new Uint32Array((A.length + 1) * w);
    for (let i = A.length - 1; i >= 0; i--) {
      for (let j = B.length - 1; j >= 0; j--) L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    }
    let i = 0;
    let j = 0;
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { same(A[i]); i++; j++; } else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) del(A[i++]); else add(B[j++]);
    }
    while (i < A.length) del(A[i++]);
    while (j < B.length) add(B[j++]);
  } else {
    for (const t of A) del(t);
    for (const t of B) add(t);
    const inB = new Set(B);
    if (A.some((t) => inB.has(t))) out.rough = true;
  }
  for (let i = a.length - q; i < a.length; i++) same(a[i]);
  return out;
}

/* Keeps DIFF_CONTEXT unchanged lines next to each change and puts { k: '~', count } where the rest were. */
function foldUnchanged(rows) {
  const out = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].k !== ' ') { out.push(rows[i++]); continue; }
    let j = i;
    while (j < rows.length && rows[j].k === ' ') j++;
    const head = i === 0 ? 0 : DIFF_CONTEXT;
    const tail = j === rows.length ? 0 : DIFF_CONTEXT;
    if (j - i > head + tail + 1) {
      out.push(...rows.slice(i, i + head), { k: '~', count: j - i - head - tail }, ...rows.slice(j - tail, j));
    } else {
      out.push(...rows.slice(i, j));
    }
    i = j;
  }
  return out;
}

/* What git writes between a file's "diff --git" line and its "---" line: what was done to the file, none of its lines. */
const GIT_FILE_HEAD = /^(?:(?:new|deleted) file mode \d+|(?:old|new) mode \d+|index \S+(?: \d+)?|(?:dis)?similarity index \d+%|(?:rename|copy) (?:from|to) .+)$/;

/* The paths of a "diff --git a/<from> b/<to>" line: the same path twice in the usual case, which a space in it
   leaves no doubt about, else split at the first " b/". */
function gitDiffPaths(rest) {
  const s = rest.trim();
  const half = (s.length - 1) / 2;
  if (Number.isInteger(half) && s[half] === ' ' && s.startsWith('a/') && s.startsWith('b/', half + 1) && s.slice(2, half) === s.slice(half + 3)) {
    return { from: s.slice(2, half), to: s.slice(2, half) };
  }
  const m = /^a\/(.+?) b\/(.+)$/.exec(s);
  return m ? { from: m[1], to: m[2] } : { from: s, to: s };
}

/* The path a "---" or "+++" line names, without git's "a/" or "b/" and without the time diff(1) writes after a tab
   (git quotes a path with a tab in it); null for /dev/null, the side a file added or deleted does not have. */
function diffSide(rest, prefix) {
  const p = rest.split('\t')[0].trim();
  return p === '/dev/null' ? null : p.startsWith(prefix) ? p.slice(prefix.length) : p;
}

/*
 * The rows of a patch: OpenCode's apply_patch text (*** Update File: …) or a unified diff. Each file of a diff has a
 * row naming it, "Add <path>" for one the diff adds and "Delete <path>" for one it deletes, by the side of its "---"
 * and "+++" lines that is /dev/null or by what git says of it: a git diff's files start at their "diff --git" lines, so
 * that one with no "---" and "+++" lines (an empty file added or deleted, a file only moved or made executable) is
 * named too, and git's lines before its name are not taken for lines of the file.
 */
function patchOps(text) {
  const rows = [];
  const files = [];
  const lines = textLines(text);
  /* A git diff's file whose row is still to come: its paths before and after, and 'Add' or 'Delete' when git says so. */
  let git = null;
  const name = (path, verb) => { files.push(path); rows.push({ k: 'f', t: verb ? `${verb} ${path}` : path }); git = null; };
  const named = () => { if (git) name(git.verb === 'Delete' ? git.from : git.to, git.verb); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = /^diff --git (.+)$/.exec(line))) { named(); git = { ...gitDiffPaths(m[1]), verb: '' }; continue; }
    if (git && GIT_FILE_HEAD.test(line)) {
      if (/^new file mode /.test(line)) git.verb = 'Add';
      else if (/^deleted file mode /.test(line)) git.verb = 'Delete';
      else if ((m = /^(?:rename|copy) (from|to) (.+)$/.exec(line))) git[m[1] === 'from' ? 'from' : 'to'] = m[2].trim();
      continue;
    }
    if (/^\*\*\* (Begin|End) Patch/.test(line) || /^index /.test(line) || line.startsWith('\\')) continue;
    /* A file's two header lines; a removed line that starts with "--" is not one. */
    if (line.startsWith('--- ') && (lines[i + 1] || '').startsWith('+++ ')) {
      const from = diffSide(line.slice(4), 'a/');
      const to = diffSide(lines[i + 1].slice(4), 'b/');
      const verb = to === null ? 'Delete' : from === null ? 'Add' : git ? git.verb : '';
      if (to !== null || from !== null) name(to === null ? from : to, verb);
      git = null;
      i++;
      continue;
    }
    named();
    if ((m = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line))) { files.push(m[2].trim()); rows.push({ k: 'f', t: `${m[1]} ${m[2].trim()}` }); continue; }
    if ((m = /^\*\*\* Move to: (.+)$/.exec(line))) { rows.push({ k: 'f', t: `Move to ${m[1].trim()}` }); continue; }
    if (line.startsWith('@@')) { rows.push({ k: '@', t: line }); continue; }
    if (line.startsWith('+')) rows.push({ k: '+', t: line.slice(1) });
    else if (line.startsWith('-')) rows.push({ k: '-', t: line.slice(1) });
    else rows.push({ k: ' ', t: line.startsWith(' ') ? line.slice(1) : line });
  }
  named();
  return { rows, path: files[0] || '', files };
}

/* The paths a call's patch changes, in its order and each once, where it changes more than one; null otherwise. Its
   row names each of them, as Codex's page has a row of each file a change writes, rather than only the first. */
const PATCH_FILES_MAX = 50;
function patchFilesOf(input) {
  const patch = input && typeof input === 'object' ? pick(input, ['patchText', 'patch_text', 'patch']) : undefined;
  if (patch === undefined) return null;
  const files = [...new Set(patchOps(patch).files.filter((p) => typeof p === 'string' && p && !/[\n\0]/.test(p)))];
  return files.length > 1 ? files.slice(0, PATCH_FILES_MAX).map((p) => p.slice(0, FILE_PATH_MAX)) : null;
}
/* Those paths as a call's row writes them: each by its name. */
const patchFilesSummary = (files) => oneLine(files.map((p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p).join(', '), FILE_PATH_MAX);

/* Row `r` of a change with its line clipped for a page of agent `engine`: on a Claude Code page to its first
   DIFF_LINE_CLAUDE characters, not half of a pair of code units, `gone` adding those left out; elsewhere to DIFF_LINE
   and an ellipsis. */
function clipRow(r, engine) {
  if (typeof r.t !== 'string') return r;
  if (engine !== 'claude') return r.t.length > DIFF_LINE ? { ...r, t: `${r.t.slice(0, DIFF_LINE)}…` } : r;
  if (r.t.length <= DIFF_LINE_CLAUDE) return r;
  let t = r.t.slice(0, DIFF_LINE_CLAUDE);
  if (/[\ud800-\udbff]$/.test(t)) t = t.slice(0, -1);
  return { ...r, t, gone: (Number.isSafeInteger(r.gone) && r.gone > 0 ? r.gone : 0) + r.t.length - t.length };
}

/* For a change to several files, the lines each file adds and removes, keyed by the text of the row that names the file
   ({ k: 'f' }): its '+' and '-' rows up to the next file's row, a "Move to" row naming the same file's new place; none
   for a file it deletes. Counted over all the rows, before those past DIFF_ROWS are left out: a Codex page ends each
   file's row with them (codex-chat.js fileCounts), and a file cut short would otherwise count only its lines shown. */
function filesOf(rows) {
  const out = {};
  let at = null;
  for (const r of rows) {
    if (!r) continue;
    if (r.k === 'f') {
      const t = String(r.t || '');
      if (/^Move to /.test(t)) continue;
      at = /^Delete /.test(t) ? null : (out[t] = { added: 0, removed: 0 });
    } else if (at && r.k === '+') at.added += 1;
    else if (at && r.k === '-') at.removed += 1;
  }
  return out;
}

/* { kind, path, rows, added, removed, more, files } for the page of agent `engine`, `more` being the rows past
   DIFF_ROWS and `files` (filesOf) there for a change naming its files; `rough` set when the rows are lineOps' rough ones,
   whose counts are then the most the change may add and remove. */
function changeView(kind, path, rows, rough = false, engine = '') {
  let added = 0;
  let removed = 0;
  for (const r of rows) { if (r.k === '+') added++; else if (r.k === '-') removed++; }
  const shown = rows.slice(0, DIFF_ROWS).map((r) => clipRow(r, engine));
  const files = rows.some((r) => r && r.k === 'f') ? { files: filesOf(rows) } : {};
  return { kind, path: String(path || ''), rows: shown, added, removed, more: Math.max(0, rows.length - DIFF_ROWS), ...files, ...(rough ? { rough: true } : {}) };
}

const pick = (o, keys) => { for (const k of keys) if (typeof o[k] === 'string') return o[k]; return undefined; };
const PATH_KEYS = ['filePath', 'file_path', 'filepath', 'path'];

/* The agents whose patch calls a page in the Claude Code panel's look draws (panelPatchRows); a Codex page draws a
   patch as Codex's own page does. */
const PANEL_PATCHES = new Set(['opencode', 'antigravity']);
/* Patch rows `rows` (patchOps) as such a page draws them under the call's row, which names the patch's file: a patch of
   one file it updates has no row naming that file again, and a hunk's "@@" line with nothing after its marks is no line
   of words, only the gap between two hunks (a '@' row with no text), none before a file's first line. */
function panelPatchRows(rows) {
  const heads = rows.filter((r) => r.k === 'f');
  const one = heads.length === 1 && rows[0] === heads[0] && /^Update /.test(heads[0].t);
  const out = [];
  for (const r of one ? rows.slice(1) : rows) {
    if (r.k === '@' && /^@@\s*(?:@@\s*)?$/.test(r.t)) {
      const last = out[out.length - 1];
      if (last && last.k !== 'f' && last.k !== '@') out.push({ k: '@', t: '' });
      continue;
    }
    out.push(r);
  }
  return out;
}

/*
 * The change an edit, write or patch call makes, worked out from its arguments: old and new strings (edit, multiedit),
 * the whole content (a write), or a patch's text, for the page of agent `engine` (changeView). null for any other call.
 */
function changeOf(name, input, engine = '') {
  if (!input || typeof input !== 'object') return null;
  if (engine === 'claude' && name === 'NotebookEdit') return cellChange(input, engine);
  const where = pick(input, PATH_KEYS) || '';
  const before = pick(input, ['oldString', 'old_string', 'old_str']);
  const after = pick(input, ['newString', 'new_string', 'new_str']);
  if (before !== undefined && after !== undefined) {
    const ops = lineOps(textLines(before), textLines(after));
    return changeView('edit', where, foldUnchanged(ops).map(({ k, t, count }) => (k === '~' ? { k, count } : { k, t })), !!ops.rough, engine);
  }
  if (Array.isArray(input.edits) && input.edits.length) {
    const rows = [];
    let rough = false;
    for (const e of input.edits) {
      if (!e || typeof e !== 'object') continue;
      const o = pick(e, ['oldString', 'old_string', 'old_str']);
      const n = pick(e, ['newString', 'new_string', 'new_str']);
      if (o === undefined || n === undefined) continue;
      if (rows.length) rows.push({ k: '@', t: '' });
      const ops = lineOps(textLines(o), textLines(n));
      rough = rough || !!ops.rough;
      rows.push(...foldUnchanged(ops).map(({ k, t, count }) => (k === '~' ? { k, count } : { k, t })));
    }
    return rows.length ? changeView('edit', where, rows, rough, engine) : null;
  }
  const patch = pick(input, ['patchText', 'patch_text', 'patch']);
  if (patch !== undefined) {
    const p = patchOps(patch);
    const rows = PANEL_PATCHES.has(engine) ? panelPatchRows(p.rows) : p.rows;
    return rows.length ? changeView('patch', where || p.path, rows, false, engine) : null;
  }
  const content = pick(input, ['content']);
  if (content !== undefined && /write|create/i.test(String(name || ''))) return changeView('write', where, textLines(content).map((t) => ({ k: '+', t })), false, engine);
  return null;
}

/* The stand-in file name whose extension sets how a cell's lines are coloured, by the cell's kind. */
const CELL_COLOR_PATHS = Object.freeze({ markdown: 'cell.md', raw: 'cell.txt' });
/*
 * The cell a Claude Code NotebookEdit writes, as the panel's new look draws it under the call's row: the cell's new
 * source, its lines numbered from 1 and counted at the row's right ("1 line": `whole`, `lines` and `uncounted`, as
 * claude-count-lead.js writes them), or, for a cell the call inserts, its lines marked as added; `colorPath` the file
 * name its lines are coloured as (CELL_COLOR_PATHS), the notebook's own being JSON. null for a cell the call deletes,
 * and for an empty source, which have no lines.
 */
function cellChange(input, engine) {
  const where = typeof input.notebook_path === 'string' ? input.notebook_path : '';
  const lines = input.edit_mode !== 'delete' && typeof input.new_source === 'string' ? textLines(input.new_source) : [];
  if (!lines.length) return null;
  const colorPath = CELL_COLOR_PATHS[input.cell_type] || 'cell.py';
  if (input.edit_mode === 'insert') return { ...changeView('cell', where, lines.map((t, i) => ({ k: '+', t, n: i + 1 })), false, engine), colorPath };
  const view = changeView('cell', where, lines.map((t, i) => ({ k: ' ', t, o: i + 1, n: i + 1 })), false, engine);
  return { ...view, whole: true, lines: lines.length, uncounted: true, added: 0, removed: 0, colorPath };
}

/* A Write's change `change`, its input's text as lines added (changeOf), as the whole text it wrote when its result
   tells no lines it added or removed: each line unchanged and numbered from 1, with `whole`, `lines` and `uncounted`
   as claude-count-lead.js writes them ("3 lines"). null for any other change. */
function writtenWhole(change) {
  if (!change || change.kind !== 'write' || !Array.isArray(change.rows) || !change.rows.length || !change.rows.every((r) => r && r.k === '+')) return null;
  const rows = change.rows.map((r, i) => ({ ...r, k: ' ', o: i + 1, n: i + 1 }));
  return { ...change, rows, whole: true, lines: change.added, uncounted: true, added: 0, removed: 0 };
}

const sameRows = (a, b) => !!a && !!b && JSON.stringify(a.rows) === JSON.stringify(b.rows);

/* The lines an OpenCode read's result gave, numbered as OpenCode numbers the lines it gives the model ("00012| …", "12:
   …"): { from, count }, the number of the first such line and how many follow it one after another, up to the first
   line that is not one (the tag or the note after them); null for a result with no such line. The page writes them at
   the read's row's right (media/claude-read-lines.js endWords). */
const OC_READ_LINE = /^\s*(\d+)(?:\| ?|: ?)/;
function openCodeReadLines(text) {
  const lines = String(text || '').split('\n');
  const start = lines.findIndex((l) => OC_READ_LINE.test(l));
  if (start < 0) return null;
  const from = Number(OC_READ_LINE.exec(lines[start])[1]);
  if (!Number.isSafeInteger(from) || from < 1) return null;
  let count = 0;
  for (let i = start; i < lines.length; i++) {
    const m = OC_READ_LINE.exec(lines[i]);
    if (!m || Number(m[1]) !== from + count) break;
    count++;
  }
  return { from, count };
}

/* The change an edit's result gives, numbered as in the file (Claude Code's `display.patch`), or null. A Write's whole
   text in place of its lines changed keeps `whole`, `lines` and `uncounted` (src/engines/claude/edit-patch.js); a line
   it gives cut keeps `gone`, the characters left off its end. */
function changeOfPatch(display, engine = '') {
  const p = display && typeof display === 'object' ? display.patch : null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.rows)) return null;
  const num = (v) => (Number.isInteger(v) && v > 0 ? v : undefined);
  const rows = p.rows.filter((r) => r && [' ', '-', '+', '@'].includes(r.k) && typeof r.t === 'string')
    .map((r) => (r.k === '@' ? { k: '@', t: '' } : { k: r.k, t: r.t, ...(num(r.o) ? { o: r.o } : {}), ...(num(r.n) ? { n: r.n } : {}), ...(num(r.gone) ? { gone: r.gone } : {}) }));
  if (!rows.some((r) => r.k !== '@')) return null;
  const view = changeView('edit', p.path, rows, false, engine);
  if (Number.isInteger(p.added) && p.added >= 0) view.added = p.added;
  if (Number.isInteger(p.removed) && p.removed >= 0) view.removed = p.removed;
  if (Number.isInteger(p.more) && p.more > 0) view.more += p.more;
  if (p.whole === true && Number.isInteger(p.lines) && p.lines > 0 && rows.every((r) => r.k === ' ')) {
    Object.assign(view, { whole: true, lines: p.lines, ...(p.uncounted === true ? { uncounted: true, added: 0, removed: 0 } : {}) });
  }
  return view;
}

/* A permission request's whole before and after texts, with line numbers and the unchanged runs folded, for the page of
   agent `engine`. */
function changeOfTexts(path, before, after, engine = '') {
  const b = typeof before === 'string' ? before : '';
  const ops = lineOps(textLines(b), textLines(after));
  return changeView(b ? 'edit' : 'write', path, foldUnchanged(ops), !!ops.rough, engine);
}

const TODO_STATES = new Set(['pending', 'in_progress', 'completed', 'cancelled']);
/* The list a todowrite call sets: [{ content, status }], or null. */
function todosOf(name, input) {
  if (!/^todo_?write$/i.test(String(name || '')) || !input || !Array.isArray(input.todos)) return null;
  const list = input.todos.filter((t) => t && typeof t.content === 'string' && t.content.trim())
    .slice(0, 100).map((t) => ({ content: oneLine(t.content, 300), status: TODO_STATES.has(t.status) ? t.status : 'pending' }));
  return list.length ? list : null;
}

/* Claude Code's task tools: TaskCreate adds a task, whose number its result gives ("Task #3 created successfully"),
   TaskUpdate sets one's status (or deletes it) and words. The conversation's tasks are kept in `s.tasks`
   ({ order: [id], byId: { id: { content, status } } }), and a TaskUpdate's row shows the whole list after it, as a
   todowrite's does; a TaskCreate's row names the task it adds. */
const TASK_STATES = new Set(['pending', 'in_progress', 'completed']);
/* Calls a Claude Code conversation shows no row for. */
const HIDDEN_TOOLS = new Set(['ToolSearch']);
const tasksOf = (s) => (s.tasks && Array.isArray(s.tasks.order) ? s.tasks : { order: [], byId: {} });
const taskList = (t) => t.order.map((id) => t.byId[id]).filter(Boolean).slice(0, 100).map((x) => ({ content: x.content, status: x.status }));
function taskCall(s, name, input) {
  const n = String(name || '');
  const i = input && typeof input === 'object' ? input : {};
  if (n === 'TaskCreate' && typeof i.subject === 'string' && i.subject.trim()) return { s, summary: oneLine(i.subject, 300) };
  if (n !== 'TaskUpdate' || i.taskId == null) return null;
  const t = tasksOf(s);
  const id = String(i.taskId);
  const byId = { ...t.byId };
  let order = t.order;
  const had = byId[id] || { content: `Task ${id}`, status: 'pending' };
  if (i.status === 'deleted') { delete byId[id]; order = order.filter((x) => x !== id); } else {
    byId[id] = { content: typeof i.subject === 'string' && i.subject.trim() ? oneLine(i.subject, 300) : had.content, status: TASK_STATES.has(i.status) ? i.status : had.status };
    if (!order.includes(id)) order = [...order, id];
  }
  const tasks = { order, byId };
  const todos = taskList(tasks);
  return { s: { ...s, tasks }, todos: todos.length ? todos : null, summary: todos.length ? todoSummary(todos) : 'No tasks' };
}
/* A TaskCreate's result: the task it added, by the number the result gives. */
function taskCreated(s, call, content) {
  const m = /\bTask #(\w+) created\b/.exec(String(content || ''));
  if (!call || call.name !== 'TaskCreate' || !m) return s;
  const t = tasksOf(s);
  const id = m[1];
  return { ...s, tasks: { order: t.order.includes(id) ? t.order : [...t.order, id], byId: { ...t.byId, [id]: { content: call.summary || `Task ${id}`, status: 'pending' } } } };
}

function todoSummary(todos) {
  const done = todos.filter((t) => t.status === 'completed').length;
  return `${todos.length} item${todos.length === 1 ? '' : 's'}${done ? ` · ${done} done` : ''}`;
}

/* The longest path a call's file may have. A call's words that are its path are cut no shorter (summarizeInput), so
   that a row still finds its file at their start, however deep the folder the file is in. */
const FILE_PATH_MAX = 1024;

/* The file a call reads or writes: { path, line? }; a notebook a Claude Code NotebookEdit edits is its file too. */
function fileOf(input, change) {
  const where = input && typeof input === 'object' ? pick(input, [...PATH_KEYS, 'notebook_path']) : undefined;
  const p = where || (change && change.path) || '';
  if (!p || p.length > FILE_PATH_MAX || /[\n\0]/.test(p)) return null;
  const from = input && Number(input.offset);
  return from >= 1 ? { path: p, line: Math.floor(from) } : { path: p };
}

/* ---------- forms ---------- */

function optionsOf(list) {
  return (Array.isArray(list) ? list : []).filter((o) => o && (typeof o.const === 'string' || typeof o.const === 'number'))
    .map((o) => ({ value: String(o.const), label: String(o.title || o.const), description: typeof o.description === 'string' ? o.description : '',
      ...(typeof o.preview === 'string' && o.preview.trim() ? { preview: clip(o.preview, 8000) } : {}) }));
}

/*
 * Builds a form's fields from the JSON Schema object an agent's question carries: text, choice (one of), multi (any
 * of), boolean, number and integer. A string property `<key>_custom` next to a choice or multi `<key>` is that
 * field's own-answer box (`otherKey`), the way OpenCode's question tool asks.
 */
function formFields(schema) {
  const props = schema && typeof schema === 'object' && schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const required = new Set(Array.isArray(schema && schema.required) ? schema.required : []);
  const fields = [];
  for (const [key, p] of Object.entries(props)) {
    if (!p || typeof p !== 'object') continue;
    const base = {
      key,
      title: String(p.title || key),
      description: typeof p.description === 'string' ? p.description : '',
      required: required.has(key),
    };
    if (p.default !== undefined) base.default = p.default;
    if (p.type === 'array') {
      const items = p.items || {};
      const listed = Array.isArray(items.anyOf) ? items.anyOf : Array.isArray(items.oneOf) ? items.oneOf : null;
      const options = listed ? optionsOf(listed) : optionsOf((Array.isArray(items.enum) ? items.enum : []).map((v) => ({ const: v })));
      fields.push({ ...base, type: 'multi', options, minItems: Number(p.minItems) || 0, maxItems: Number(p.maxItems) || 0 });
    } else if (p.type === 'boolean') {
      fields.push({ ...base, type: 'boolean' });
    } else if (p.type === 'number' || p.type === 'integer') {
      const f = { ...base, type: p.type };
      if (typeof p.minimum === 'number') f.minimum = p.minimum;
      if (typeof p.maximum === 'number') f.maximum = p.maximum;
      fields.push(f);
    } else if (Array.isArray(p.oneOf) || Array.isArray(p.anyOf) || Array.isArray(p.enum)) {
      /* oneOf or anyOf, when given beside enum, carries each option's title and description. */
      const listed = Array.isArray(p.oneOf) ? p.oneOf : Array.isArray(p.anyOf) ? p.anyOf : null;
      const options = listed ? optionsOf(listed) : optionsOf(p.enum.map((v, i) => ({ const: v, title: Array.isArray(p.enumNames) ? p.enumNames[i] : v })));
      fields.push({ ...base, type: 'choice', options });
    } else {
      const f = { ...base, type: 'text' };
      if (typeof p.maxLength === 'number') f.maxLength = p.maxLength;
      if (typeof p.minLength === 'number') f.minLength = p.minLength;
      if (['email', 'uri', 'date', 'date-time'].includes(p.format)) f.format = p.format;
      fields.push(f);
    }
  }
  for (const f of fields) {
    if (f.type !== 'text' || !f.key.endsWith('_custom')) continue;
    const owner = fields.find((g) => g.key === f.key.slice(0, -'_custom'.length) && (g.type === 'choice' || g.type === 'multi'));
    if (owner) { owner.otherKey = f.key; owner.otherLabel = f.description || 'Your own answer'; f.otherOf = owner.key; }
  }
  return fields.filter((f) => !f.otherOf);
}

/* What a Codex form asks of a field, in the words of Codex's own form: "Choose at least 2 items", "Use up to 40
   characters", "Enter a whole number from 1 to 9", "Use a valid email address"; '' when it asks nothing of the kind. */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function boundsWords(min, max, one, many) {
  const lo = Number(min) || 0, hi = Number(max) || 0;
  if (lo && hi && lo === hi) return `exactly ${plural(lo, one, many)}`;
  if (lo && hi) return `${lo}–${hi} ${many}`;
  if (lo) return `at least ${plural(lo, one, many)}`;
  if (hi) return `up to ${plural(hi, one, many)}`;
  return '';
}
const FORMAT_WORDS = { email: 'email address', uri: 'URL', date: 'date', 'date-time': 'date and time, such as 2026-01-30T14:30:00Z' };
function codexAsk(f) {
  if (f.type === 'multi') { const b = boundsWords(f.minItems, f.maxItems, 'item', 'items'); return b ? `Choose ${b}` : ''; }
  if (f.type === 'number' || f.type === 'integer') {
    const lo = typeof f.minimum === 'number', hi = typeof f.maximum === 'number';
    const range = lo && hi && f.minimum === f.maximum ? ` equal to ${f.minimum}` : lo && hi ? ` from ${f.minimum} to ${f.maximum}`
      : lo ? ` of at least ${f.minimum}` : hi ? ` of at most ${f.maximum}` : '';
    return `${f.type === 'integer' ? 'Enter a whole number' : 'Enter a number'}${range}`;
  }
  if (f.type === 'text') {
    if (f.format) return `Use a valid ${FORMAT_WORDS[f.format]}`;
    const b = boundsWords(f.minLength, f.maxLength, 'character', 'characters');
    return b ? `Use ${b}` : '';
  }
  return '';
}
/* Whether `text` reads as a value of `format`. */
function formatFits(format, text) {
  if (format === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
  if (format === 'uri') { try { return !!new URL(text).protocol; } catch { return false; } }
  if (format === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));
  if (format === 'date-time') return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) && !Number.isNaN(Date.parse(text));
  return true;
}

/*
 * Builds the answer's content from the form values: values[key] is a string, an array of strings (multi) or a
 * boolean, and values[otherKey] is the own-answer text. Returns { content, errors }; each error is a sentence for the
 * user, such as "Count: enter a whole number." With `opts.codex` the sentence after the field's title is the one
 * Codex's own form shows (codexAsk), or "Check this answer and try again" for a field that asks nothing more than an
 * answer, and a yes-or-no is answered only once Yes or No is picked (values[key] '' is neither).
 */
function formContent(fields, values, opts = {}) {
  const v = values && typeof values === 'object' ? values : {};
  const codex = !!(opts && opts.codex);
  const content = {};
  const errors = [];
  for (const f of Array.isArray(fields) ? fields : []) {
    const raw = v[f.key];
    const other = f.otherKey && typeof v[f.otherKey] === 'string' ? v[f.otherKey].trim() : '';
    if (other) content[f.otherKey] = other;
    let answered = !!other;
    const before = errors.length;
    /* Codex's words for what is wrong with this field; the sentence Tower writes otherwise. */
    const wrong = (own) => errors.push(`${f.title}: ${codex ? codexAsk(f) || 'Check this answer and try again' : own}`);
    if (f.type === 'choice') {
      const pick = typeof raw === 'string' && f.options.some((o) => o.value === raw) ? raw : '';
      if (pick) { content[f.key] = pick; answered = true; }
    } else if (f.type === 'multi') {
      const picks = (Array.isArray(raw) ? raw : []).map(String).filter((x) => f.options.some((o) => o.value === x));
      if (picks.length) { content[f.key] = picks; answered = true; }
      const n = picks.length + (other ? 1 : 0);
      if (f.maxItems && n > f.maxItems) wrong(`pick at most ${f.maxItems}.`);
      else if (f.minItems && n && n < f.minItems) wrong(`pick at least ${f.minItems}.`);
    } else if (f.type === 'boolean') {
      if (codex && f.required && raw !== true && raw !== false && raw !== 'true' && raw !== 'false') { /* not picked */ } else {
        content[f.key] = raw === true || raw === 'true';
        answered = true;
      }
    } else if (f.type === 'number' || f.type === 'integer') {
      const text = raw == null ? '' : String(raw).trim();
      if (text) {
        const n = Number(text);
        if (!Number.isFinite(n) || (f.type === 'integer' && !Number.isInteger(n))) wrong(`enter ${f.type === 'integer' ? 'a whole number' : 'a number'}.`);
        else if (typeof f.minimum === 'number' && n < f.minimum) wrong(`at least ${f.minimum}.`);
        else if (typeof f.maximum === 'number' && n > f.maximum) wrong(`at most ${f.maximum}.`);
        else { content[f.key] = n; answered = true; }
      }
    } else {
      const text = typeof raw === 'string' ? raw : '';
      if (text.trim()) {
        if (f.maxLength && text.length > f.maxLength) wrong(`at most ${f.maxLength} characters.`);
        else if (f.minLength && text.length < f.minLength) wrong(`at least ${f.minLength} characters.`);
        else if (f.format && !formatFits(f.format, text.trim())) wrong(`not a valid ${FORMAT_WORDS[f.format].replace(/,.*/, '')}.`);
        else { content[f.key] = text; answered = true; }
      }
    }
    if (f.required && !answered && errors.length === before) wrong('needs an answer.');
  }
  return { content, errors };
}

/* ---------- what is the agent's own, and synthetic messages worth a line ---------- */

/* { label, text } for a synthetic message the page shows folded: a hook's feedback; null for any other, such as a
   work-plan line a plugin added. */
function asideOf(ev) {
  const text = String(ev.text || '');
  if (ev.hook === true) return text.trim() ? { label: 'Hook feedback', text: clip(text.trim()) } : null;
  return null;
}

/* A notice Agent Tower sent the agent (NOTICE_HEAD): what a `claude --bg` session handed back is a message of that
   session's (a user item whose `sender` has `kind` 'job', its title and its id), and the notice is a line the page
   draws as the program's (`system`, with the notice as `raw`) when it tells of more than that, its line then saying
   what else it tells of. */
function agentTowerNotice(s, text, at) {
  const { jobs, other, rest } = jobResults(text);
  for (const j of jobs) s = addSpeech(s, { kind: 'job', sourceId: '', sessionId: '', title: j.title, job: j.job }, clip(j.result), at);
  const words = jobs.length && other ? rest.join('\n') : text.slice(NOTICE_HEAD.length).trim();
  if (other || !jobs.length) s = addAside(s, { label: 'Agent Tower notice', text: clip(words), system: true, raw: clip(text) }, at);
  return s;
}

/* Appends a message of `sender`'s, not the user's, to the turn in progress or, before any, to what the next turn takes,
   which is then not the user's unless the user also wrote in it. */
/* `keeps` leaves whose turn it is as it was: a subagent's report, which carries on the user's work. */
function addSpeech(s, sender, text, at, more = {}, keeps = false) {
  const r = append({ ...s, lastAt: at }, { kind: 'user', turn: s.turn ? s.turn.id : null, at, text, sender, ...more });
  if (s.turn) return keeps ? r.s : { ...r.s, turnBy: s.turnBy === 'user' ? 'user' : 'message' };
  const by = s.loose ? s.loose.by : '';
  return { ...r.s, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by: keeps ? by : by === 'user' ? 'user' : 'message' } };
}

/* A notice Agent Tower sent the agent (NOTICE_HEAD) began the turn (origin 'notice'): the turn's own line, which says
   the agent began it, goes, and the turn ends without a chime unless the user also wrote in it.
   One that comes before its turn gives the turn that starts next the same. */
function noticeBegan(s) {
  const last = s.items[s.items.length - 1];
  if (s.turn && last && last.kind === 'notice' && last.own === true && last.turn === s.turn.id && !last.origin) s = replace(s, last.id, { hidden: true, own: false });
  /* A Codex conversation's turn that a notice began (a detached command ended) is not the user's either ('notice'), but
     ends with its chime, such a turn counting as the user's for its chime (head().byNotice). */
  const by = s.engine === 'codex' ? 'notice' : 'message';
  const kept = (b) => b === 'user' || b === 'message';
  if (s.turn) return kept(s.turnBy) ? s : { ...s, turnBy: by };
  return { ...s, loose: { ids: s.loose ? s.loose.ids : [], by: s.loose && kept(s.loose.by) ? s.loose.by : by } };
}

/* Appends an aside to the turn in progress or, before any, to what the next turn takes; whose turn it is stays. */
function addAside(s, aside, at) {
  if (!aside) return s;
  const r = append({ ...s, lastAt: at }, { kind: 'aside', turn: s.turn ? s.turn.id : null, at, label: aside.label, text: aside.text,
    ...(aside.system ? { system: true, raw: aside.raw || aside.text } : {}) });
  return s.turn ? r.s : { ...r.s, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by: s.loose ? s.loose.by : '' } };
}

const OTHER_STATES = { running: 'running', done: 'done', failed: 'error' };

/* The hook runs a turn ended with (Codex's turnEnd.hookRuns): [{ id, eventName, source, status, statusMessage, entries:
   [{ kind, text }], durationMs }], at most HOOK_RUNS, each text at most HOOK_TEXT characters. */
const HOOK_RUNS = 200;
const HOOK_TEXT = 4000;
function hookRunsOf(list) {
  const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
  return (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object').slice(0, HOOK_RUNS).map((r) => ({
    id: str(r.id, 200), eventName: str(r.eventName, 100), source: str(r.source, 1024),
    status: ['completed', 'blocked', 'failed', 'stopped'].includes(r.status) ? r.status : 'completed',
    statusMessage: typeof r.statusMessage === 'string' ? r.statusMessage.slice(0, HOOK_TEXT) : null,
    entries: (Array.isArray(r.entries) ? r.entries : []).filter((e) => e && typeof e.text === 'string').slice(0, 20)
      .map((e) => ({ kind: ['warning', 'stop', 'feedback', 'context', 'error'].includes(e.kind) ? e.kind : 'context', text: e.text.slice(0, HOOK_TEXT) })),
    durationMs: typeof r.durationMs === 'number' && isFinite(r.durationMs) && r.durationMs >= 0 ? r.durationMs : 0,
  }));
}

/* The queued message a userMessage brings back: the one with its text, else the first whose text it starts with, then a
   line end, as Claude Code gives back a message with the files that went with it after its text; -1 for none. */
function queuedIndex(queued, text) {
  const t = String(text || '').trim();
  const own = (q) => String(q.sent != null ? q.sent : q.text).trim();
  const exact = queued.findIndex((q) => own(q) === t);
  if (exact >= 0) return exact;
  return queued.findIndex((q) => { const o = own(q); return !!o && t.startsWith(o) && /^\r?\n/.test(t.slice(o.length)); });
}

/* The `messageId` a userMessage names, '' for none. */
const messageIdOf = (ev) => (typeof ev.messageId === 'string' && ev.messageId ? ev.messageId.slice(0, 200) : '');
const MAX_HELD = 50;

/* Whether the message with this id is in the log as one the agent took up; the newest items are looked at first. */
function takenAlready(s, messageId) {
  const items = s.items || [];
  for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'user' && items[i].messageId === messageId) return true;
  return false;
}

/* A message the agent holds for a turn to take up (userMessage `held`): a row of head().held, in the place of the
   page's own copy of it, or of the held row it gave before under the same id. The copy is the one in the queue
   (ui.queued) or, for one sent while the page still had the conversation idle (ui.sending), the last of the rows
   drawn as sending with its words, which goes from the log. Its words are cut where the message's will be once it is
   taken up (clip). `full` keeps the words as sent, which Edit gives back; head() leaves it out. */
function holdMessage(s, ev, messageId, at) {
  const text = String(ev.text || '');
  const held = s.held || [];
  const known = held.findIndex((x) => x.messageId === messageId);
  const qi = queuedIndex(s.queued, text);
  const queued = qi >= 0 ? [...s.queued.slice(0, qi), ...s.queued.slice(qi + 1)] : s.queued;
  const sending = s.sending || [];
  const back = known >= 0 || qi >= 0 ? -1 : queuedIndex([...sending].reverse(), text);
  const si = back < 0 ? -1 : sending.length - 1 - back;
  const shown = si >= 0 ? s.items[indexOf(sending[si].id)] : null;
  if (si >= 0) s = replace({ ...s, sending: [...sending.slice(0, si), ...sending.slice(si + 1)] }, sending[si].id, { sending: false, hidden: true });
  const from = supervisorOf(text);
  const peer = from ? null : senderOf(text);
  const row = { messageId, text: clip(from ? from.body : peer ? peer.body : text), typed: !from && !peer,
    at: known >= 0 ? held[known].at : (qi >= 0 && s.queued[qi].at) || (shown && shown.at) || at, full: text.slice(0, MAX_SHOWN * 10) };
  if (from) row.supervisor = { sourceId: from.sourceId, sessionId: from.sessionId, title: from.title };
  if (peer) row.sender = { sourceId: peer.sourceId, sessionId: peer.sessionId, title: peer.title };
  /* A notice, and a hand-off, which the row draws as they are drawn once taken up. Neither is words the user typed:
     it offers no Edit, and once withdrawn it does not come back to the message box, where sending it would make it
     the user's. */
  const told = from ? null : relayOf(text);
  if (told && told.notice) { row.notice = told.notice; delete row.sender; }
  if (told && told.sender && !peer) { row.sender = told.sender; row.text = clip(told.body); }
  if (told && (told.notice || told.sender)) row.typed = false;
  /* Not written to the agent yet (Claude Code's `waiting`): it can be taken back, but not sent at once. */
  if (ev.waiting === true) row.waiting = true;
  const attached = attachmentsOf(ev.attachments);
  if (attached.length) row.attachments = attached;
  const next = known >= 0 ? held.map((x, i) => (i === known ? row : x)) : [...held, row].slice(-MAX_HELD);
  return { ...s, queued, held: next };
}

/* What a userMessageWithdrawn takes away: the held row it names, or, for a message the agent did not give at all
   ('unsent': its program did not start, or the message could not be written), the row of the message it named by an
   id of its own (OpenCode's, shown as its turn began), else the earliest of the page's own rows of the messages it
   sent, as it showed one sent while idle (ui.sending) or queued (ui.queued). { kind: 'held' | 'shown' | 'sending' |
   'queued', id, text, typed, queued } with the words as sent, or null for none. */
function withdrawnOf(s, ev) {
  const messageId = messageIdOf(ev || {});
  const held = messageId ? (s.held || []).find((x) => x.messageId === messageId) : null;
  if (held) return { kind: 'held', id: messageId, text: held.full, typed: held.typed, queued: true };
  if (!ev || ev.reason !== 'unsent') return null;
  const shown = messageId ? s.items.find((x) => x.kind === 'user' && x.ownMessageId === messageId && !x.hidden) : null;
  if (shown) return { kind: 'shown', id: shown.id, text: shown.text, typed: !shown.supervisor && !shown.sender && !shown.wakeup, queued: false };
  const sending = (s.sending || [])[0];
  const page = (s.queued || [])[0];
  const sentAt = sending ? (s.items[indexOf(sending.id)] || {}).at || 0 : 0;
  if (sending && (!page || sentAt <= (page.at || 0))) return { kind: 'sending', id: sending.id, text: sending.text, typed: true, queued: false };
  if (page) return { kind: 'queued', id: page.id, text: page.sent != null ? page.sent : page.text, typed: !page.supervisor && !page.sender, queued: true };
  return null;
}

/* The held row `messageId` leaves head().held. */
function unhold(s, messageId) {
  const i = messageId ? (s.held || []).findIndex((x) => x.messageId === messageId) : -1;
  return i < 0 ? s : { ...s, held: [...s.held.slice(0, i), ...s.held.slice(i + 1)] };
}

const OTHER_LEVELS = ['notice', 'warning', 'error'];
const NOTE_FORMS = new Set(['note', 'note_and_more', 'columns']);
function onOther(s, ev, at) {
  const otherKind = String(ev.kind || '');
  /* Codex's own page leaves hook runs out of the conversation: they are the turn's (turnEnd.hookRuns), shown as a
     warning above the message box and in Hook stats. */
  if (otherKind === 'hook/completed') return s;
  const title = oneLine(ev.title || otherKind || 'Event', 300);
  if (!title) return s;
  /* A message a hook blocked before the model saw it (Claude Code's 'promptBlocked') shows as the user's message, as
     Claude Code's panel draws it, with the warning after it; it leaves the queue. */
  const blocked = otherKind === 'promptBlocked' && ev.detail && typeof ev.detail.prompt === 'string' ? ev.detail.prompt : '';
  if (blocked.trim() && !(typeof ev.id === 'string' && s.others[ev.id])) {
    const turn = s.turn ? s.turn.id : null;
    const last = lastItem(s, (it) => it.kind === 'user');
    const qi = queuedIndex(s.queued, blocked);
    if (qi >= 0) s = { ...s, queued: [...s.queued.slice(0, qi), ...s.queued.slice(qi + 1)] };
    if (!last || last.turn !== turn || String(last.text).trim() !== blocked.trim()) s = append(s, { kind: 'user', turn, at, text: blocked }).s;
  }
  const state = OTHER_STATES[ev.status] || 'done';
  const text = typeof ev.text === 'string' ? clip(ev.text) : '';
  const patch = { otherKind, title, text, detail: ev.detail === undefined || ev.detail === null ? '' : inputText(ev.detail), state, doneAt: state === 'running' ? null : at };
  /* How much a line the program gave the user weighs (Claude Code's informational lines, `level`). */
  if (OTHER_LEVELS.includes(ev.level)) patch.level = ev.level;
  /* A note the page's host writes itself rather than the program (the line /copy leaves, host/transcript.js). */
  if (ev.panelNote === true) patch.panelNote = true;
  /* A row the engine took back (Codex's suggestion of Approve for me once answered or withdrawn) is marked on the
     item, so that a page rebuilt from the item shows no card for it. */
  if (ev.withdrawn === true) patch.withdrawn = true;
  if (otherKind === TURN_DIFF && text) {
    const p = patchOps(text);
    if (p.rows.length) patch.change = changeView('patch', p.path, p.rows, false, s.engine);
  }
  const files = otherKind === TURN_DIFF ? turnFiles(ev.detail) : null;
  if (files) patch.files = files;
  /* The model the model box switched to between turns (Claude Code's /model run on its own, outside a turn), which
     Claude Code's panel draws as a line across the log naming the model (`switchedTo`); a /model typed in a message
     stays its turn's line. */
  const run = ev.detail && typeof ev.detail === 'object' ? ev.detail : null;
  /* The new problems the editor reported after Claude Code changed a file (its Editor problems line): how many. */
  if (otherKind === 'ideDiagnostics' && run && Array.isArray(run.problems)) patch.problemCount = run.problems.length;
  /* A Codex review started in a conversation of its own (reviewDelivery 'detached'): the row opens that conversation
     (`reviewChat`, its session id) rather than showing what names it. */
  if (otherKind === 'review' && run && typeof run.sessionId === 'string' && run.sessionId) {
    patch.reviewChat = run.sessionId.slice(0, 200);
    patch.detail = '';
  }
  if (otherKind === 'localCommand' && !s.turn && run && run.command === 'model' && typeof run.args === 'string' && oneLine(run.args.trim(), 200)) {
    patch.switchedTo = oneLine(run.args.trim(), 200);
  }
  /* What a command typed in a message printed, which the transcript keeps after the message (Claude Code's
     `commandResult`) and the panel draws under the command as its result; for /model, a line across the log naming
     the model it set. */
  if (otherKind === 'localCommand' && ev.commandResult === true) {
    patch.commandResult = true;
    const set = state !== 'error' && !text.trim().includes('\n') ? /^Set model to `?([^\s`()]+)/.exec(text.trim()) : null;
    if (set) patch.switchedTo = oneLine(set[1], 200);
  }
  /* The note form a command's answer takes when the program gives one (`noteForm`), by which Claude Code's panel draws
     it as a note; not for what it wrote to stderr. */
  if (otherKind === 'localCommand' && run && NOTE_FORMS.has(run.form) && state !== 'error') patch.noteForm = run.form;
  /* An answer in no note form (`commandAnswer`) of a command the program names or gives the outcome of, which the panel
     draws as a reply of its own after a short dash. Not for what a command wrote as an error, a command that failed or
     one a plugin started. */
  else if (otherKind === 'localCommand' && run && (run.command || run.outcome) && run.outcome !== 'failed' && run.plugin !== true && state !== 'error') {
    patch.commandAnswer = true;
  }
  const id = typeof ev.id === 'string' ? ev.id : '';
  const known = id ? s.others[id] : '';
  if (known && s.items[indexOf(known)]) return { ...replace(s, known, patch), lastAt: at };
  const r = append(s, { kind: 'other', turn: s.turn ? s.turn.id : null, at, ...patch });
  s = id ? { ...r.s, others: { ...r.s.others, [id]: r.id } } : r.s;
  if (s.turn && state === 'running') s = { ...s, turn: { ...s.turn, others: [...(s.turn.others || []), r.id] } };
  return { ...s, lastAt: at };
}

/* The sender of another conversation's message that the program gave the model: the conversation an Agent Tower line
   or Claude Code's envelope names, with the session `fromSession` names when the envelope names none. A sender known
   only by the name Claude Code gave it carries `nameOnly`, and the page shows the title the conversation list has for
   its session instead. */
function peerSender(text, from, fromSession) {
  const peer = senderOf(text);
  if (peer && peer.sessionId) return { sender: { sourceId: peer.sourceId, sessionId: peer.sessionId, title: peer.title || from }, body: peer.body };
  const sender = { sourceId: 'claude-code', sessionId: fromSession, title: (peer && peer.title) || from };
  if (fromSession) sender.nameOnly = true;
  return { sender, body: peer ? peer.body : text };
}

/*
 * A userMessage the program marked `synthetic` with an `origin` (src/contracts.js), drawn as the Claude Code panel draws
 * it: a message from another conversation as a user item with its sender; a scheduled prompt as a user item with
 * `wakeup` and `fired`, what fired it, whose turn is not the user's unless the user also wrote in it; a subagent's
 * report as an aside, its label naming the subagent and its text the report; a background task's end as an info line.
 * The turn's own line saying the agent began it (`own`) gives way to what follows it when that is the latest item and
 * has its origin, or any origin when the line names none: the task's line takes its words, origin and time, and the line
 * is hidden before anything else, so the turn shows one row for what began it. A second message in the turn adds a row
 * of its own.
 */
function originMessage(s, ev, at) {
  const text = String(ev.text || '');
  /* A Claude Code scheduled prompt already shown under this id gets these words and keeps its place, turn and time: the
     engine gives the prompt again once it has read its words back from the transcript (src/engines/claude/mapper.js
     onStarted()). */
  if (ev.origin === 'scheduled' && s.engine === 'claude' && typeof ev.messageId === 'string' && ev.messageId) {
    const shown = s.items.find((it) => it.kind === 'user' && it.wakeup === true && it.messageId === ev.messageId && !it.hidden);
    if (shown) return replace(s, shown.id, { text, fired: WAKEUPS[ev.wakeup] || WAKEUP_ANY });
  }
  const from = typeof ev.from === 'string' ? ev.from.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  const turn = s.turn ? s.turn.id : null;
  const last = s.items[s.items.length - 1];
  /* The turn's own line gives way to a message of its origin, and the line that names none to a message of any. */
  const own = s.turn && last && last.kind === 'notice' && last.own === true && last.turn === turn && (!last.origin || last.origin === ev.origin) ? last : null;
  /* Rows that come before any turn belong to the turn that starts next; `by` says whose that turn is. */
  const placed = (r, by) => (s.turn ? r.s : { ...r.s, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by } });
  const keptBy = s.loose ? s.loose.by : '';
  /* A notice the engine marks noLine (Claude Code's of a background task's end while the conversation runs) has no
     rows: it only takes the place of the turn's own line, which then goes. */
  if (ev.origin === 'task-notification' && ev.noLine === true) return own ? { ...replace(s, own.id, { hidden: true, own: false }), lastAt: at } : s;
  if (ev.origin === 'task-notification') {
    const task = taskNoticeOf(text);
    at = endedWithSession(s, task, at);
    const line = task ? taskNoticeText(task) : 'A background task ended.';
    const raw = clip(text.trim(), 4000);
    const rows = taskRows(task, line, raw, s.engine === 'claude');
    if (own && rows.length === 1 && rows[0].kind === 'notice') return { ...replace(s, own.id, { text: line, own: false, origin: ev.origin, at, system: true, raw, ...(rows[0].task ? { task: rows[0].task } : {}), ...(rows[0].event ? { event: rows[0].event } : {}) }), lastAt: at };
    if (own) s = replace(s, own.id, { hidden: true, own: false });
    return addTaskRows(s, task, line, at, keptBy, raw);
  }
  if (own) s = replace(s, own.id, { hidden: true, own: false });
  /* An event from outside the conversation: its words fold under a line of the program's that says what it is
     (eventLine()). */
  if (ev.origin === 'event') {
    const line = eventLine(text);
    const r = append({ ...s, lastAt: at }, { kind: 'aside', turn, at, label: line.label, text: clip(line.text), origin: ev.origin,
      system: true, raw: clip(line.text) });
    if (s.turn) return { ...r.s, turnBy: s.turnBy === 'user' ? 'user' : 'message' };
    return placed(r, keptBy === 'user' ? 'user' : 'message');
  }
  /* A subagent's report, or what it sent this conversation while it ran, is a message of the subagent's; `agentId`,
     where the engine gives it, is the call that started the subagent, the subagent's childId on the agent map. */
  const agent = typeof ev.agentId === 'string' && ev.agentId ? ev.agentId : ev.fromTool;
  if (ev.origin === 'subagent-report') return addSpeech(s, subagentSender(from, agent), clip(text.trim()), at, { origin: ev.origin }, true);
  if (ev.origin === 'subagent-message') return addSpeech(s, subagentSender(from, agent), clip(agentMessageOf(text).trim()), at, { origin: ev.origin });
  const messageId = typeof ev.messageId === 'string' && ev.messageId ? { messageId: ev.messageId } : {};
  if (ev.origin === 'scheduled') {
    const item = { kind: 'user', turn, at, text, wakeup: true, fired: WAKEUPS[ev.wakeup] || WAKEUP_ANY, ...messageId };
    const r = append({ ...s, lastAt: at }, item);
    if (s.turn) return { ...r.s, turnBy: s.turnBy === 'user' ? 'user' : 'message' };
    return placed(r, keptBy === 'user' ? 'user' : 'message');
  }
  const fromSession = typeof ev.fromSession === 'string' ? ev.fromSession.trim() : '';
  const peer = peerSender(text, from, fromSession);
  /* A supervisor's notice another conversation passed on is Agent Tower's notice, drawn as one, not as that
     conversation's message. */
  /* A hand-off another conversation passed on is a message of the conversation that handed it on, as one Agent Tower
     brings is. */
  const handed = handoffOf(peer.body);
  const told = handed ? null : noticeParts(peer.body);
  if (told) return addAside(s, { label: told.label, text: clip(told.text), system: true, raw: clip(peer.body) }, at);
  const r = append({ ...s, lastAt: at }, { kind: 'user', turn, at, text: handed ? handed.body : peer.body, sender: handed ? handed.sender : peer.sender, origin: ev.origin, ...messageId });
  if (s.turn) return { ...r.s, turnBy: s.turnBy === 'user' ? 'user' : 'message' };
  return placed(r, keptBy === 'user' ? 'user' : 'message');
}

/* ---------- the reducer ---------- */

function reduce(s, ev, now) {
  if (!s) s = initialState();
  if (!ev || typeof ev.type !== 'string') return s;
  const at = timeOf(s, ev.at, now);
  if ((ev.type === 'turnStart' || ev.type === 'turnEnd') && s.inTurn) s = { ...s, inTurn: 0 };
  /* The box that says the program quit goes once a message is sent, or a turn starts, as the Claude Code panel's does. */
  if (s.exited && (ev.type === 'turnStart' || ev.type === 'ui.sending' || (ev.type === 'userMessage' && ev.synthetic !== true))) s = { ...s, exited: null };
  switch (ev.type) {
    case 'turnStart':
      if (s.turn) s = endTurn(s, { reason: 'endTurn' }, at);
      /* turnStart names the model as <provider>/<model>; its context window comes later, with ui.model or usage. */
      if (typeof ev.modelId === 'string' && ev.modelId && (!s.model || s.model.id !== ev.modelId)) {
        s = { ...s, model: { id: ev.modelId, name: ev.modelId, vendor: '', contextWindow: 0 } };
      }
      {
        const loose = s.loose;
        s = takeLoose({ ...startTurn(s, ev.turnId, at, ev.effort), turnBy: '' }, loose);
        /* The mode the turn runs in (OpenCode's build or plan), which its figures keep for Implement this plan?. */
        if (typeof ev.mode === 'string' && ev.mode && s.turn) s = { ...s, turn: { ...s.turn, mode: oneLine(ev.mode, 64) } };
        if (QUIET_ORIGINS.includes(ev.origin) && s.turnBy !== 'user') s = { ...s, turnBy: 'message' };
        /* A turn the agent began itself has no user message to explain the reply that follows, unless one came just
           before it. The line is the turn's own (`own`) until what began the turn takes its place (originMessage). */
        const origin = ev.unsolicited === true && typeof ev.origin === 'string' && ORIGIN_NOTES[ev.origin] ? ev.origin : '';
        const note = ev.unsolicited === true && !loose && ev.origin !== 'notice' ? ownTurnNote(s.engine, origin) : '';
        if (note) s = append(s, { kind: 'notice', turn: s.turn.id, at, level: 'info', text: note, unsolicited: true, own: true, ...(origin ? { origin } : {}) }).s;
      }
      return s;

    case 'userMessage': {
      /* Text the program gave the model that the user did not type: a background task's end, another conversation's
         message, a subagent's report or a scheduled prompt (`origin`), each drawn as what it is; otherwise a hook's
         feedback and a notice about work left running are drawn folded, and text a plugin added is left out. */
      if (ev.synthetic === true) {
        if (ev.hook === true && ev.origin === 'stop-hook') return hookWentOn(s, at);
        if (typeof ev.origin === 'string' && ORIGIN_NOTES[ev.origin]) return originMessage(s, ev, at);
        if (String(ev.text || '').startsWith(NOTICE_HEAD)) {
          /* Drawn without its end line; words after it are a message the program joined to the notice, the user's
             unless they begin as something else, under the record's id. */
          const [said, after] = splitEnd(String(ev.text));
          /* The page's own row of it, shown as it was sent or queued, gives way to it. */
          const si = queuedIndex(s.sending || [], String(ev.text));
          if (si >= 0) s = replace({ ...s, sending: [...s.sending.slice(0, si), ...s.sending.slice(si + 1)] }, s.sending[si].id, { sending: false, hidden: true });
          const qi = queuedIndex(s.queued, String(ev.text));
          if (qi >= 0) s = { ...s, queued: [...s.queued.slice(0, qi), ...s.queued.slice(qi + 1)] };
          const told = agentTowerNotice(noticeBegan(s), said, at);
          return after ? reduce(told, { type: 'userMessage', text: after, at, messageId: ev.messageId, attachments: ev.attachments }, now) : told;
        }
        return addAside(s, asideOf(ev), at);
      }
      /* A notice and the message after it, which Claude Code gives the model as one once both waited for a turn to end, as
         the history then has them: the notice, then the rest as the message it was. */
      const [said, after] = splitEnd(String(ev.text || ''));
      if (after && ev.held !== true) return reduce(reduce(s, { ...ev, text: said, messageId: '' }, now), { ...ev, text: after }, now);
      const mid = messageIdOf(ev);
      if (ev.held === true && mid) {
        /* Held again after it was taken up, as a history read while the agent took it can give it: already in the log. */
        if (takenAlready(s, mid)) return s;
        return holdMessage(s, { ...ev, text: said }, mid, at);
      }
      /* A held message taken up: its item comes at the end of the log, where its row was drawn. */
      const wasHeld = !!mid && (s.held || []).some((x) => x.messageId === mid);
      if (wasHeld) s = unhold(s, mid);
      /* The rows the page drew hold the text as it was sent; the log shows a notice without its last line. */
      const sent = String(ev.text || '');
      const text = said;
      let queued = s.queued;
      const qi = queuedIndex(queued, sent);
      if (qi >= 0) queued = [...queued.slice(0, qi), ...queued.slice(qi + 1)];
      const task = taskNoticeOf(text);
      if (task) {
        /* The end of a background task, which Claude Code tells the model as a message: a line, and no change to whose
           turn it is. */
        return addTaskRows({ ...s, queued }, task, taskNoticeText(task), at, s.loose ? s.loose.by : '', clip(text.trim(), 4000));
      }
      const woke = timerLine.timerLineOf(text);
      const from = woke ? null : supervisorOf(text);
      const enveloped = from || woke ? null : senderOf(text);
      /* A supervisor's notice another conversation passed on is drawn as the notice, not as that conversation's message. */
      const passed = enveloped && isNotice(enveloped.body) ? enveloped.body : '';
      const peer = passed ? null : enveloped;
      const item = { kind: 'user', turn: s.turn ? s.turn.id : null, at, text: woke ? woke.rest : from ? from.body : peer ? peer.body : text };
      if (woke) item.wakeup = true;
      /* A Claude Code page heads its box with what fired it (chat/media/line-msg.js). */
      if (woke && woke.kind === 'scheduled') { item.scheduled = woke.name; item.fired = woke.name ? `Scheduled task "${woke.name}"` : 'Scheduled task'; }
      if (from) item.supervisor = { sourceId: from.sourceId, sessionId: from.sessionId, title: from.title };
      if (peer) item.sender = { sourceId: peer.sourceId, sessionId: peer.sessionId, title: peer.title };
      /* An id of the agent core's own (`ownId`) only paired the held row with this message, and names it to a
         userMessageWithdrawn (withdrawnOf). */
      if (typeof ev.messageId === 'string' && ev.messageId && ev.ownId !== true) item.messageId = ev.messageId;
      if (typeof ev.messageId === 'string' && ev.messageId && ev.ownId === true) item.ownMessageId = ev.messageId.slice(0, 200);
      /* The id a Codex conversation sent the message under, which names the row its record comes to
         (userMessageRecorded). */
      if (s.engine === 'codex' && typeof ev.clientId === 'string' && ev.clientId) item.clientId = ev.clientId.slice(0, 200);
      /* Codex's request for a code review (/review), which its page marks. */
      if (ev.review === true) item.review = true;
      /* The objective of a Codex goal the user set, which Codex's page marks "Sent as goal". */
      if (ev.goal === true) item.goal = true;
      /* The program recorded this message as a slash command it ran, so the page draws its name as a command
         (userWords). */
      if (ev.command === true && /^\/\S/.test(item.text)) item.command = true;
      /* Codex's answers to its model's questions, whose question lines Codex's page draws in a quieter colour. */
      const reply = questionReplyOf(ev);
      if (reply) item.questionReply = reply;
      const shown = attachmentsOf(ev.attachments);
      if (shown.length) item.attachments = shown;
      /* A message that comes before its turn starts, as Codex sends it, belongs to the turn that starts next. */
      const before = s.turn ? s.turnBy : s.loose ? s.loose.by : '';
      /* A wake-up's message is not the user's: the turn it starts ends without a chime unless the user also wrote in it. */
      const by = (woke || peer || (!from && isNotice(passed || text))) && before !== 'user' ? 'message' : 'user';
      /* A message the user wrote, or a supervisor sent for them, answers the questions the agent left in its reply. */
      if (!woke && !peer && (from || !isNotice(passed || text))) s = answerAsks(s, text, at, !!reply);
      /* A hand-off is a message of the conversation that handed it on; any other notice an extension sent is not the
         user's either, and the page draws it as a line of the program's (`system`, with the notice as `raw`). */
      const handed = !woke && !from && !peer ? handoffOf(passed || text) : null;
      if (handed) { item.text = handed.body; item.sender = handed.sender; }
      const notice = !woke && !from && !peer && !handed ? noticeParts(passed || text) : null;
      const row = notice ? { kind: 'aside', turn: item.turn, at, label: notice.label, text: clip(notice.text), system: true, raw: clip(text),
        /* Codex's own page folds a notice to all of its lines. */
        ...(s.engine === 'codex' ? { line: clip(notice.line) } : {}) } : item;
      /* A user item shown already under this id takes the message in its place, in its turn and at its time. */
      const shownAt = item.messageId && !wasHeld && s.engine !== 'codex' ? s.items.findIndex((it) => it.kind === 'user' && it.messageId === item.messageId && !it.hidden) : -1;
      if (shownAt >= 0) {
        const kept = s.items[shownAt];
        return replace({ ...s, queued, lastAt: at }, kept.id, { ...row, turn: kept.turn, at: kept.at });
      }
      /* The message the page showed as it sent it (ui.sending) comes back in that row's place, in its turn. */
      const si = wasHeld ? -1 : queuedIndex(s.sending || [], sent);
      if (si >= 0) {
        const kept = s.sending[si];
        const held = s.items[indexOf(kept.id)];
        s = replace({ ...s, queued, lastAt: at, sending: [...s.sending.slice(0, si), ...s.sending.slice(si + 1)] }, kept.id,
          { ...row, turn: held ? held.turn : row.turn, at: held ? held.at : at, sending: false });
        if (s.turn) return { ...s, turnBy: by };
        return s.loose ? { ...s, loose: { ...s.loose, by } } : s;
      }
      const r = append({ ...s, queued, lastAt: at }, row);
      if (s.turn) return { ...r.s, turnBy: by };
      return { ...r.s, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by } };
    }

    /* The time Claude Code recorded a message at, which its replay of the message gives and its transcript keeps
       (src/engines/claude/conversation.js recorded()): the message's row takes it in place of the time the page sent
       the message, as the Claude Code panel takes the replay's time, so the row reads the same once the conversation is
       drawn again from its transcript or from the events its host kept. */
    case 'userMessageTime': {
      const mid = messageIdOf(ev);
      const when = Number(ev.at);
      if (s.engine !== 'claude' || !mid || !(when > 0)) return s;
      for (let i = s.items.length - 1; i >= 0; i--) {
        const it = s.items[i];
        if (it.kind === 'user' && it.messageId === mid) return it.at === when ? s : replace(s, it.id, { at: when });
      }
      return s;
    }

    /* The record Codex keeps a message under, which a Codex conversation gives once a turn takes up a message it sent
       (src/engines/codex/conversation.js): the row of that message takes it, as the row of a replayed one has it. */
    case 'userMessageRecorded': {
      const c = typeof ev.clientId === 'string' ? ev.clientId.slice(0, 200) : '';
      const mid = messageIdOf(ev);
      if (s.engine !== 'codex' || !c || !mid) return s;
      for (let i = s.items.length - 1; i >= 0; i--) {
        const it = s.items[i];
        if (it.kind === 'user' && it.clientId === c) return it.messageId === mid ? s : replace(s, it.id, { messageId: mid });
      }
      return s;
    }

    case 'text': {
      s = { ...addDelta(s, 'text', ev.delta, at, phaseOf(ev), replyIdOf(ev)), retry: null };
      /* The model that wrote it, which the page writes after the row's time and delay, also on a row of words right
         after the thinking row of the same answer; on a Claude Code page with the context share and the cost a call
         takes (rowFigures). */
      const last = s.items[s.items.length - 1];
      if (last && last.kind === 'text' && last.rowModel == null) {
        const fields = rowFigures(s);
        s = awaitsUsage(replace(s, last.id, fields), last.id, fields);
      }
      return s;
    }

    /* The agent finished the block of its reply the turn's last row is writing (src/engines/contract.js textEnd): the
       row is `ended`, written whole, and the page draws all of it at once, as the Claude Code panel draws a text block
       whole at its content_block_stop. Nothing changes when the turn's last row is not text, or is of another reply. */
    case 'textEnd': {
      const last = s.items[s.items.length - 1];
      const reply = replyIdOf(ev);
      if (!s.turn || !last || last.kind !== 'text' || last.turn !== s.turn.id || last.ended === true || s.stepsCut) return s;
      if (reply && last.replyId && last.replyId !== reply) return s;
      return replace(s, last.id, { ended: true });
    }

    /* Claude Code's estimate of the tokens a thinking block has used while it shows no thinking text yet, as its
       panel's new look writes it in the working row; null when that block ends or its text starts. */
    case 'thinkingTokens':
      return { ...s, thinkingTokens: Number.isInteger(ev.estimate) && ev.estimate >= 0 ? ev.estimate : null };

    case 'reasoning': {
      /* A thinking block with no words to show (a signature alone) comes as an empty delta with how long it took: the
         reasoning row of the turn still waiting for its time takes it, or else a row of its own without words, which
         the Claude Code panel's new look draws as "Thought for Ns" only from THOUGHT_SHOWN_MS on. */
      if (!ev.delta) {
        /* The row before steps left out is not the one that thought. */
        const lastRow = s.stepsCut ? null : s.items[s.items.length - 1];
        /* A narration whose words streamed is told so with the message of its whole block: the row of those words is
           marked (Claude Code's engine, mapper.js thoughtMarkOf). */
        if (ev.narration === true && s.turn && lastRow && lastRow.kind === 'reasoning' && lastRow.turn === s.turn.id && lastRow.narration !== true) s = replace(s, lastRow.id, { narration: true });
        /* So is one that came in one message with the model's words (besideWords), the row of the thought of that
           reply, whose words may be drawn after it by then. */
        if (ev.besideWords === true) {
          const row = streamedThought(s, ev);
          if (row && row.besideWords !== true) s = replace(s, row.id, { besideWords: true });
        }
        if (!Number.isFinite(ev.durationMs) || ev.durationMs < 0) return s;
        if (s.turn && lastRow && lastRow.kind === 'reasoning' && lastRow.turn === s.turn.id && lastRow.durationMs == null) return replace(s, lastRow.id, { durationMs: ev.durationMs });
        if (ev.durationMs < THOUGHT_SHOWN_MS) return s;
        s = ensureTurn(s, at);
        const reply = replyIdOf(ev);
        const fields = rowFigures(s);
        const r = append({ ...s, retry: null }, { kind: 'reasoning', turn: s.turn.id, at, text: '', durationMs: ev.durationMs, ...fields, ...(reply ? { replyId: reply } : {}) });
        return awaitsUsage(r.s, r.id, fields);
      }
      s = { ...addDelta(s, 'reasoning', ev.delta, at, '', replyIdOf(ev)), retry: null };
      /* How long the model thought, where the engine says (Claude Code's thinking_duration_ms): the page writes
         "Thought for Ns" from it. */
      const last = s.items[s.items.length - 1];
      if (Number.isFinite(ev.durationMs) && ev.durationMs >= 0 && last && last.kind === 'reasoning') s = replace(s, last.id, { durationMs: ev.durationMs });
      /* A thought the model wrote as narration (Claude Code's `narration`), which Focus view keeps out of its folds. */
      if (ev.narration === true && last && last.kind === 'reasoning' && last.narration !== true) s = replace(s, last.id, { narration: true });
      /* A thought that came in one message with the model's words (Claude Code's `besideWords`), which Focus view
         keeps in view with them, as Claude Code's panel keeps that message's row whole (media/focus-folds.js folded). */
      if (ev.besideWords === true && last && last.kind === 'reasoning' && last.besideWords !== true) s = replace(s, last.id, { besideWords: true });
      /* The model that thought, which the page writes after the row's time; on a Claude Code page with the context
         share and the cost a call takes (rowFigures). */
      if (last && last.kind === 'reasoning' && last.rowModel == null) {
        const fields = rowFigures(s);
        s = awaitsUsage(replace(s, last.id, fields), last.id, fields);
      }
      return s;
    }

    case 'toolCall': {
      s = ensureTurn(s, at);
      /* Claude Code's ToolSearch loads the tools it holds back until they are used; its panel shows no row for it. */
      if (s.engine === 'claude' && HIDDEN_TOOLS.has(ev.name)) return { ...s, turn: { ...s.turn, hidden: { ...(s.turn.hidden || {}), [ev.id]: true } } };
      const change = changeOf(ev.name, ev.input, s.engine);
      const task = s.engine === 'claude' ? taskCall(s, ev.name, ev.input) : null;
      if (task) s = task.s;
      const todos = todosOf(ev.name, ev.input) || (task && task.todos) || null;
      const actions = actionsOf(ev.name, ev.input);
      const mcp = mcpOf(ev.mcp);
      /* A patch of several files has no one file for its row to open or whose folder to show. */
      const patchFiles = change && change.kind === 'patch' ? patchFilesOf(ev.input) : null;
      const file = patchFiles ? null : fileOf(ev.input, change) || actionFile(actions);
      const prompt = SUBAGENT_CALLS.has(ev.name) && ev.input && typeof ev.input.prompt === 'string' ? clip(ev.input.prompt) : null;
      const described = shellDescription(ev.name, ev.input);
      const figures = callFigures(s);
      const r = append(s, {
        kind: 'tool', turn: s.turn.id, at, toolId: ev.id, name: ev.name || 'tool',
        /* A patch names its files only inside its text, whose first line says nothing. */
        summary: task ? task.summary : todos ? todoSummary(todos) : patchFiles ? patchFilesSummary(patchFiles)
          : change && change.kind === 'patch' && change.path ? oneLine(change.path, FILE_PATH_MAX) : summarizeInput(ev.name, ev.input, s.engine), input: inputText(ev.input),
        state: 'running', result: '', doneAt: null,
        ...(change ? { change } : {}), ...(todos ? { todos } : {}), ...(file ? { file } : {}), ...(patchFiles ? { patchFiles } : {}), ...(prompt != null ? { prompt } : {}),
        ...(described ? { description: described.slice(0, 2000) } : {}),
        ...(figures.callFigures ? { callFigures: figures.callFigures } : {}), ...(figures.callFacts ? { callFacts: figures.callFacts } : {}),
        ...(actions ? { actions } : {}), ...(mcp ? { mcp } : {}),
        ...(subagentOf(ev) ? { subagent: subagentOf(ev) } : {}),
        /* The namespace of a dynamic tool (Codex's), which tells apart two tools of the same name. */
        ...(typeof ev.namespace === 'string' && ev.namespace ? { namespace: ev.namespace } : {}),
        ...(replyIdOf(ev) ? { replyId: replyIdOf(ev) } : {}),
        /* A call that came in one message with the model's words: Focus view keeps it, as Claude Code's panel keeps
           that message's row (src/engines/contract.js toolCall besideWords; media/chat.js focusHidden). */
        ...(ev.besideWords === true ? { besideWords: true } : {}),
        /* How many questions an AskUserQuestion call of several asks: Focus view's row counts each, as the Claude Code
           panel's does ("asked 2 questions"); the input it keeps is cut short and is not read for it. */
        ...(ev.name === 'AskUserQuestion' && ev.input && Array.isArray(ev.input.questions) && ev.input.questions.length > 1 ? { questionCount: Math.min(ev.input.questions.length, 50) } : {}),
      });
      return { ...r.s, retry: null, lastAt: at, turn: { ...r.s.turn, tools: { ...r.s.turn.tools, [ev.id]: r.id }, sinceUsage: [...(r.s.turn.sinceUsage || []), r.id],
        ...(figures.callFacts ? { unwindowed: true } : {}) } };
    }

    case 'toolOutput': {
      /* What a call prints while it runs goes into its result as it comes: its last characters, up to what a result
         shows, after a first line saying that some were cut, as Codex's page keeps a running command's output. The
         call's toolResult then gives the whole. A call the user stopped (aborted) still takes it: its process may go
         on. `skipped` counts what the agent printed before `delta` and did not pass on. */
      if (typeof ev.delta !== 'string' || !ev.delta || (s.turn && s.turn.hidden && s.turn.hidden[ev.id])) return s;
      const itemId = (s.turn && s.turn.tools[ev.id]) || (lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id) || {}).id;
      const call = itemId ? s.items[indexOf(itemId)] : null;
      if (!call || (call.state !== 'running' && call.state !== 'aborted')) return s;
      const skipped = Number.isFinite(ev.skipped) && ev.skipped > 0;
      const joined = skipped ? ev.delta : (call.liveCut ? call.result.slice(OUTPUT_CUT.length) : call.result) + ev.delta;
      let tail = joined.length > MAX_SHOWN ? joined.slice(-MAX_SHOWN) : joined;
      /* Not half of a character written as two code units. */
      if (tail.length < joined.length && /^[\udc00-\udfff]/.test(tail)) tail = tail.slice(1);
      const cut = !!call.liveCut || skipped || tail.length < joined.length;
      return replace(s, itemId, { result: cut ? OUTPUT_CUT + tail : tail, liveCut: cut });
    }

    case 'toolProgress': {
      /* What a running call's tool last said of its work (Codex's MCP task status), in place of the one before, which
         its row shows until its result comes or its turn ends (case 'toolResult', endTurn). */
      if (typeof ev.message !== 'string' || !ev.message.trim() || (s.turn && s.turn.hidden && s.turn.hidden[ev.id])) return s;
      const itemId = (s.turn && s.turn.tools[ev.id]) || (lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id) || {}).id;
      const call = itemId ? s.items[indexOf(itemId)] : null;
      if (!call || call.state !== 'running') return s;
      const line = ev.message.replace(/\s+/g, ' ').trim();
      const progress = line.length > MAX_SHOWN ? `${line.slice(0, MAX_SHOWN)}…` : line;
      return call.progress === progress ? s : replace(s, itemId, { progress });
    }

    case 'toolResult': {
      if (s.turn && s.turn.hidden && s.turn.hidden[ev.id]) return s;
      const call = s.turn && s.turn.tools[ev.id] ? s.items[indexOf(s.turn.tools[ev.id])] : lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id);
      /* A result that is not an error but that the engine marks failed (Claude Code's `failed`: the program's result
         text says the call failed) ends the call as an error does. */
      const patch = {
        state: ev.isError || ev.failed === true || exitFailed(call && call.name, ev.content) ? 'error' : 'done', result: clip(ev.content), doneAt: at,
        display: ev.display && typeof ev.display === 'object' ? ev.display : null,
        ...(ev.failed === true && !ev.isError ? { failed: true } : {}),
        /* What its tool said of its work while it ran goes once its result comes (case 'toolProgress'). */
        ...(call && call.progress ? { progress: null } : {}),
      };
      /* An OpenCode read's lines, which OpenCode does not count for it: from its result's numbers (openCodeReadLines). */
      if (s.engine === 'opencode' && patch.state === 'done' && call && call.name === 'read' && !(patch.display && patch.display.lines)) {
        const lines = openCodeReadLines(ev.content);
        if (lines) patch.display = { ...(patch.display || {}), lines };
      }
      /* The lines the edit changed, numbered as in the file, once its result gives them. */
      const numbered = patch.state !== 'error' ? changeOfPatch(ev.display, s.engine) : null;
      if (numbered) patch.change = numbered;
      /* What the user's answer did to the call, when the engine says (Claude Code's `outcome`), and the words they gave;
         a call stopped while its request waited is stopped before it ran (`beforeRun`). */
      if (TOOL_OUTCOMES.includes(ev.outcome)) {
        patch.outcome = ev.outcome;
        if (ev.outcome === 'interrupted' && ev.beforeRun === true) patch.beforeRun = true;
        /* A Claude Code call that may have run when the user's stop or refusal ended it (`cut`); its row says
           Interrupted. */
        if (s.engine === 'claude' && ev.outcome === 'interrupted' && ev.cut === true) patch.cut = true;
        if (typeof ev.reason === 'string' && ev.reason.trim()) patch.reason = clip(ev.reason.trim());
        /* A Claude Code call declined where the program did not say why it did not run (`unrecorded`), whose row the
           Claude Code panel does not end in Declined (media/claude-end-words.js). */
        if (s.engine === 'claude' && ev.outcome === 'declined' && ev.unrecorded === true) patch.unrecorded = true;
      }
      /* A Claude Code Write whose result tells no lines it added or removed (`uncounted`): the text of its input,
         numbered from 1 and counted by its lines alone, as the Claude Code panel draws it then ("3 lines"). */
      const counted = s.engine === 'claude' && ev.uncounted === true && patch.state === 'done' && !numbered && call && call.name === 'Write' ? writtenWhole(call.change) : null;
      if (counted) patch.change = counted;
      /* Whether a web fetch got the page, when the engine says (Claude Code's WebFetch, `fetched`). */
      if (typeof ev.fetched === 'boolean') patch.fetched = ev.fetched;
      /* A Claude Code command run in the background whose end the transcript read back does not tell (`endUnknown`),
         which the Claude Code panel draws as ended in a way it does not know; a later event of its task says more. */
      if (s.engine === 'claude' && ev.endUnknown === true) patch.backgroundOutcome = 'unknown';
      /* A failed call whose words are for the model, or whose input did not fit the tool (Claude Code's `forClaude`,
         `invalidInput`), which its row folds under a line (media/claude-tool-notes.js). */
      if (ev.forClaude === true) patch.forClaude = true;
      if (ev.invalidInput === true) patch.invalidInput = true;
      /* The parts of a failed shell call's result written for the model alone (Claude Code's `forClaudeParts`), which
         its row leaves out of the output (media/claude-ended-words.js). */
      /* A result that came as blocks of text, for the calls whose row is drawn by that (Claude Code's `resultInBlocks`:
         media/claude-tool-names.js worktreeRow). */
      if (ev.resultInBlocks === true) patch.resultInBlocks = true;
      if (Array.isArray(ev.forClaudeParts)) {
        const parts = ev.forClaudeParts.filter((p) => typeof p === 'string' && p).slice(0, FOR_CLAUDE_KEPT).map((p) => clip(p));
        if (parts.length) patch.forClaudeParts = parts;
      }
      /* Why a file tool turned the call down, and whether the call ran with input other than its own (Claude Code's
         `fileRefusal`, `inputChanged`), which its row says in a sentence (media/claude-edit-failure.js). */
      const refusal = ev.fileRefusal && typeof ev.fileRefusal === 'object' && typeof ev.fileRefusal.reason === 'string' ? ev.fileRefusal : null;
      if (refusal) {
        patch.fileRefusal = { reason: refusal.reason };
        for (const k of ['matches', 'bytes']) if (Number.isSafeInteger(refusal[k])) patch.fileRefusal[k] = refusal[k];
        if (typeof refusal.suggestion === 'string') patch.fileRefusal.suggestion = clip(refusal.suggestion, 1000);
      }
      if (ev.inputChanged === true) patch.inputChanged = true;
      /* What refused the call without asking the user, when the engine says (Claude Code's `refusedBy`: a hook, a rule,
         Don't ask mode or auto mode), whose row keeps the line over the reason (media/claude-shell-box.js). */
      if (REFUSERS.includes(ev.refusedBy)) patch.refusedBy = ev.refusedBy;
      /* How a Claude Code call's row ends besides the user's answer (src/engines/claude/mapper.js rowEndOf), written by
         media/claude-end-words.js and media/claude-refusal-words.js. */
      if (s.engine === 'claude') Object.assign(patch, claudeRowEnd(ev));
      let itemId = s.turn && s.turn.tools[ev.id];
      if (!itemId) {
        const found = lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id);
        itemId = found && found.id;
      }
      if (itemId) {
        /* Codex's plan update gives its explanation as the call's result. */
        const found = s.items[indexOf(itemId)];
        if (s.engine === 'codex' && found && found.todos && typeof ev.content === 'string' && ev.content.trim()) patch.explanation = clip(ev.content.trim(), 4000);
        if (s.engine === 'claude' && !ev.isError) s = taskCreated(s, found, ev.content);
        /* A call of a program that speaks ACP (OpenCode's, Antigravity's) that the user denied on its card ends failed,
           in the program's own words; it is marked declined, as Claude Code says of a call the user declined, so that
           its row says Declined rather than Failed. A replayed one has no request: the OpenCode engine marks its result
           so (src/opencode/mapper.js outcomeOfError). */
        if (ACP_ENGINES.has(s.engine) && patch.state === 'error' && !patch.outcome && deniedOnCard(s, itemId)) patch.outcome = 'declined';
        s = replace(s, itemId, patch);
        const asked = s.items[indexOf(itemId)].questionItem;
        if (asked) s = replace(s, asked, { doneAt: at });
        return { ...s, lastAt: at };
      }
      return append(s, {
        kind: 'tool', turn: s.turn ? s.turn.id : null, at, toolId: ev.id, name: 'tool', summary: '', input: '', ...patch,
      }).s;
    }

    case 'toolEnd': {
      /* A Claude Code call whose result came earlier and that a result of another call of the same reply now ends
         differently (src/engines/claude/mapper.js): its new outcome, and whether it may have run (`cut`) or was stopped
         while its request waited (`beforeRun`), replace what its result said. */
      if (s.engine !== 'claude' || !TOOL_OUTCOMES.includes(ev.outcome)) return s;
      const ended = (s.turn && s.turn.tools[ev.id]) || (lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id) || {}).id;
      if (!ended) return s;
      const flag = (v) => (v === true ? true : undefined);
      return replace(s, ended, { outcome: ev.outcome, cut: flag(ev.outcome === 'interrupted' && ev.cut), beforeRun: flag(ev.outcome === 'interrupted' && ev.beforeRun), reason: undefined, unrecorded: undefined });
    }

    case 'toolSkill': {
      /* The SKILL.md of the skill a Claude Code Skill call loaded (src/engines/claude/mapper.js skillFileOf), which the
         page links from the skills the turn read (media/agent-own.js turnSkills). */
      if (s.engine !== 'claude' || typeof ev.file !== 'string' || !ev.file) return s;
      const loaded = (s.turn && s.turn.tools[ev.id]) || (lastItem(s, (it) => it.kind === 'tool' && it.toolId === ev.id) || {}).id;
      return loaded ? replace(s, loaded, { skillFile: clip(ev.file, 4096) }) : s;
    }

    case 'userSkill': {
      /* The skill a Claude Code message of yours loaded with its slash command, and its SKILL.md once known
         (src/engines/claude/mapper.js, history.js), on the message's item: the page names it among the skills the turn
         read (media/agent-own.js turnSkills). An event without the file keeps the one the item has. */
      const mid = messageIdOf(ev);
      const name = typeof ev.name === 'string' ? ev.name.trim().slice(0, 200) : '';
      if (s.engine !== 'claude' || !mid || !name) return s;
      const typed = lastItem(s, (it) => it.kind === 'user' && it.messageId === mid);
      if (!typed) return s;
      const had = typed.skill && typed.skill.name === name ? typed.skill.file : '';
      const file = typeof ev.file === 'string' && ev.file ? clip(ev.file, 4096) : had;
      return typed.skill && typed.skill.name === name && typed.skill.file === file ? s : replace(s, typed.id, { skill: { name, file } });
    }

    case 'permission': {
      s = askTurn(s, at, ev);
      const req = ev.request || {};
      const { diff, ...rest } = req;
      const named = typeof ev.toolId === 'string' && ev.toolId ? toolItemOf(s, ev.toolId) : null;
      const callId = named || (ev.toolId || !s.turn ? null : [...Object.values(s.turn.tools)].reverse().find((id) => { const it = s.items[indexOf(id)]; return it && it.state === 'running' && it.name === req.tool; }));
      const call = callId ? s.items[indexOf(callId)] : null;
      const asking = call && call.state === 'running' ? callId : null;
      const texts = diff && typeof diff === 'object' && typeof diff.after === 'string';
      /* A request whose texts are only the strings its call was given, as Claude Code's Edit asks, tells nothing more
         than the call's input, and has no line numbers to show. */
      const ownStrings = texts && call && call.change && call.change.kind === 'edit'
        && sameRows(changeOf('edit', { oldString: typeof diff.before === 'string' ? diff.before : '', newString: diff.after }, s.engine), call.change);
      const whole = texts && !ownStrings ? changeOfTexts(diff.path || req.path, diff.before, diff.after, s.engine) : null;
      const change = whole || (call && call.change) || null;
      /* Claude Code's card shows an Edit as the change of its own strings, as the Claude Code panel's does: the call's
         change before the whole file's takes its place on the call's row. */
      const editChange = s.engine === 'claude' && req.tool === 'Edit' && whole && call && call.change && call.change.kind === 'edit' ? call.change : null;
      /* A Claude Code Write's row keeps the text it writes, as the Claude Code panel's row draws a Write's text until the
         call's result gives the lines it changed. */
      const ownText = s.engine === 'claude' && req.tool === 'Write' && !!whole && !!call && !!call.change && call.change.kind === 'write';
      /* What the call says it does: the request's own description, or else that of the call it asks for. */
      const described = typeof req.description === 'string' && req.description.trim() ? req.description.trim() : (call && call.description) || '';
      /* The subagent that asks: as the engine names it, else the running one whose own call the request is for. */
      const from = subagentOf(ev) || (named ? null : childAsking(s, ev.toolId));
      const r = append(s, {
        kind: 'permission', turn: s.turn ? s.turn.id : null, at, requestId: ev.requestId,
        request: { ...rest, hasDiff: !!(diff && typeof diff === 'object'), ...(described ? { description: described } : {}) }, decision: null,
        ...(change ? { change } : {}),
        ...(editChange ? { editChange } : {}),
        ...(asking ? { toolItem: asking } : {}),
        ...(from ? { subagent: from } : {}),
        ...(!from && !named && typeof ev.toolId === 'string' && ev.toolId ? { forCall: ev.toolId } : {}),
      });
      s = { ...r.s, pending: { ...r.s.pending, [ev.requestId]: r.id } };
      if (asking) s = replace(s, asking, { permissionItem: r.id });
      if (diff && typeof diff === 'object') {
        s = rememberDiff(s, ev.requestId, diff);
        /* The call's row shows the whole file's change, with line numbers, in place of what its input alone tells; a
           Claude Code Edit's row keeps the change of its own strings and a Claude Code Write's the text it writes, as
           the Claude Code panel's row does until the call's result numbers it (changeOfPatch), and after a declined or
           failed call that gives none. Such a Write keeps the whole file's change as `requestChange`, which says what
           the file was for Open diff (src/host/tool-diff.js). */
        if (callId && whole && !editChange) s = replace(s, callId, ownText ? { requestChange: whole } : { change: whole });
      }
      return settle(s);
    }

    case 'question': {
      s = askTurn(s, at, ev);
      let callId = typeof ev.toolId === 'string' && ev.toolId ? toolItemOf(s, ev.toolId) : null;
      const settled = ev.settled === 'accept' ? 'answered' : ev.settled === 'decline' || ev.settled === 'cancel' ? 'dismissed' : null;
      if (!callId && s.turn && asksAlone(s, ev)) {
        const made = askCall(s, ev, at, settled);
        s = made.s;
        callId = made.id;
      }
      const call = callId ? s.items[indexOf(callId)] : null;
      const answer = settled === 'answered' && ev.answer && typeof ev.answer === 'object' && !Array.isArray(ev.answer) ? { answer: { ...ev.answer } } : {};
      const r = append(s, {
        kind: 'question', turn: s.turn ? s.turn.id : null, at, requestId: String(ev.requestId || ''), message: String(ev.message || ''),
        fields: formFields(ev.schema), decision: settled, ...(settled ? { action: ev.settled } : {}), ...answer, ...questionWait(ev),
        ...(call ? { toolId: call.toolId, summary: call.summary || '', ...(call.replyId ? { replyId: call.replyId } : {}) } : {}),
        ...(subagentOf(ev) ? { subagent: subagentOf(ev) } : {}),
        ...(suggestionOf(ev.suggestion) ? { suggestion: suggestionOf(ev.suggestion) } : {}),
      });
      s = call ? replace(r.s, callId, { questionItem: r.id }) : r.s;
      if (settled) return s;
      return settle({ ...s, pending: { ...s.pending, [ev.requestId]: r.id } });
    }

    case 'questionSettled': {
      const itemId = s.pending[ev.requestId] ||
        (lastItem(s, (it) => it.kind === 'question' && it.requestId === ev.requestId) || {}).id;
      if (!itemId) return s;
      const pending = { ...s.pending };
      delete pending[ev.requestId];
      /* The answer's action stays on the row: a form's row says whether it was accepted, declined or cancelled. The
         answer an engine gives with it stays too, for the row drawn again from the conversation's events. */
      const action = ['accept', 'decline', 'cancel'].includes(ev.action) ? { action: ev.action } : {};
      const given = ev.answer && typeof ev.answer === 'object' && !Array.isArray(ev.answer) ? { answer: { ...ev.answer } } : {};
      s = endAskCall(s, itemId, ev.action === 'accept', at);
      const waited = s.pending[ev.requestId] ? { settledAt: at } : {};
      const settled = settle({ ...replace(s, itemId, { decision: ev.action === 'accept' ? 'answered' : 'dismissed', ...action, ...given, ...waited }), pending });
      /* The user answered it: the turn is the user's too, so its end chimes though a notice or a scheduled prompt
         started it. */
      return ev.action === 'accept' && settled.turn && (settled.turnBy === 'message' || settled.turnBy === 'notice') ? { ...settled, turnBy: 'user' } : settled;
    }

    /* A question of Claude Code's to the user that is not a tool's (request_user_dialog), drawn as a card of choices:
       auto mode's Continue / Stop, Session paused, which can also be closed (`closable`) and puts the messages the program
       took back (`retractedMessageIds`) in the message box to edit, and an MCP server's form (`schema`, its fields) or
       link (`link`), with the server's `serverName` and `message`. dialogSettled names the choice taken, or '' when the
       program took the question back. */
    case 'dialog': {
      s = ensureTurn(s, at);
      const choices = (Array.isArray(ev.choices) ? ev.choices : []).filter((c) => c && typeof c.id === 'string' && c.id)
        .map((c) => ({ id: c.id, label: String(c.label || c.id), ...(c.declines === true ? { declines: true } : {}) }));
      const schema = ev.schema && typeof ev.schema === 'object' && ev.schema.properties && typeof ev.schema.properties === 'object' && !Array.isArray(ev.schema.properties)
        ? { properties: ev.schema.properties, required: (Array.isArray(ev.schema.required) ? ev.schema.required : []).filter((x) => typeof x === 'string') } : null;
      const r = append(s, {
        kind: 'dialog', turn: s.turn.id, at, requestId: String(ev.requestId || ''), dialogKind: String(ev.kind || ''), title: String(ev.title || ''),
        paragraphs: (Array.isArray(ev.paragraphs) ? ev.paragraphs : []).filter((p) => typeof p === 'string'),
        ...(typeof ev.helpUrl === 'string' && ev.helpUrl ? { helpUrl: ev.helpUrl } : {}), choices, decision: null,
        ...(ev.closable === true ? { closable: true } : {}),
        ...(Array.isArray(ev.retractedMessageIds) ? { retractedMessageIds: ev.retractedMessageIds.filter((x) => typeof x === 'string') } : {}),
        ...(typeof ev.serverName === 'string' ? { serverName: ev.serverName } : {}), ...(typeof ev.message === 'string' ? { message: ev.message } : {}),
        ...(typeof ev.link === 'string' && /^https?:\/\//i.test(ev.link) ? { link: ev.link } : {}), ...(schema ? { schema } : {}),
      });
      return settle({ ...r.s, pending: { ...r.s.pending, [ev.requestId]: r.id } });
    }

    case 'dialogSettled': {
      const itemId = s.pending[ev.requestId] || (lastItem(s, (it) => it.kind === 'dialog' && it.requestId === ev.requestId) || {}).id;
      if (!itemId) return s;
      const pending = { ...s.pending };
      delete pending[ev.requestId];
      const waited = s.pending[ev.requestId] ? { settledAt: at } : {};
      return settle({ ...replace(s, itemId, { decision: typeof ev.choice === 'string' && ev.choice ? ev.choice : 'withdrawn', ...waited }), pending });
    }

    /* Auto mode's classifier refused a call: its row says why in the classifier's words. */
    case 'autoModeBlock': {
      const id = toolItemOf(s, typeof ev.toolId === 'string' ? ev.toolId : '');
      return id && typeof ev.reason === 'string' ? replace(s, id, { autoBlock: ev.reason || 'No reason provided' }) : s;
    }

    /* The user's answer to a question, kept on its row: OpenCode's events do not carry it, and a page
       drawn again from the state (after a rewind) needs it to show the answer. */
    case 'ui.questionAnswer': {
      const it = lastItem(s, (x) => x.kind === 'question' && x.requestId === String(ev.requestId || ''));
      if (!it || !ev.content || typeof ev.content !== 'object') return s;
      return replace(s, it.id, { answer: { ...ev.content } });
    }

    case 'compaction': {
      const status = ['running', 'completed', 'failed', 'cancelled'].includes(ev.status) ? ev.status : '';
      if (!status) return s;
      const open = s.compaction && s.items[indexOf(s.compaction)];
      const patch = { status, at, summary: typeof ev.summary === 'string' ? clip(ev.summary) : '', error: typeof ev.error === 'string' ? ev.error : '', ...compactionFacts(ev) };
      if (open && open.status === 'running') {
        s = replace(s, s.compaction, status === 'running' ? {} : patch);
      } else {
        const r = append(s, { kind: 'compaction', turn: s.turn ? s.turn.id : null, ...patch });
        s = { ...r.s, compaction: r.id };
      }
      /* `ringReset`: a Claude Code conversation's ring stands at 0% from a finished compaction until a call counts the
         context again, as the Claude Code panel zeroes its ring's count at a compact boundary; the counts it held then
         (`stale`: the head's and the last call's, `callContext`), which the turn's own end may report again, do not
         count. The newest reply's line (`line`, newestLine) shows the context at 0% too, and the cost so far, the
         newest reply's figures kept up to date until a newer reply shows. */
      const line = status === 'completed' && s.engine === 'claude' ? newestLine(s) : '';
      if (line) s = emptyLine(s, line);
      const reset = status === 'completed' && s.engine === 'claude' ? { ringReset: { stale: [s.contextUsed, s.callContext], ...(line ? { line } : {}) } } : {};
      return { ...s, compaction: status === 'running' ? s.compaction : null, lastAt: at, ...(status === 'completed' ? { contextDetail: keptDetail(s.contextDetail) } : {}), ...reset };
    }

    /* The account counts the context as it is when it answers, as a call's usage does when it comes: the head takes
       whichever came last. After a compaction, which leaves the count of the call before it, the account's count
       stands until a call counts again. */
    case 'context': {
      const d = contextDetailOf(ev);
      /* An account that counts nothing, after a switch of model, leaves one that counts in the same window and compacts
         at the same point, whichever came first: the page may have asked for the whole account meanwhile. */
      const was = s.contextDetail;
      if (d && countsNothing(d) && was && was.window === d.window && was.autoCompactAt === d.autoCompactAt) {
        return d.modelId && was.modelId !== d.modelId ? { ...s, contextDetail: { ...was, modelId: d.modelId } } : s;
      }
      return { ...s, contextDetail: d, ...(d && d.used > 0 ? { contextUsed: d.used } : {}) };
    }

    case 'subagent':
      return onSubagent(s, ev, at);

    /* Claude Code: a call that has run in the foreground for a few seconds can be moved to the background (the
       conversation's runInBackground()); its row offers that while it runs (`movable`). */
    case 'foreground': {
      const id = toolItemOf(s, typeof ev.toolId === 'string' ? ev.toolId : '');
      const it = id ? s.items[indexOf(id)] : null;
      return it && it.state === 'running' && !it.movable ? replace(s, id, { movable: true }) : s;
    }

    case 'background': {
      const id = typeof ev.id === 'string' ? ev.id : '';
      if (!id || (ev.status !== 'running' && ev.status !== 'done')) return s;
      const before = s.background[id];
      /* How it ended, when the end says so in words the page knows (BACKGROUND_OUTCOMES); an end that does not keeps
         what an earlier end said. */
      const outcome = ev.status === 'done' && BACKGROUND_OUTCOMES.has(ev.outcome) ? ev.outcome : '';
      const kept = outcome || (ev.status === 'done' && before && before.status === 'done' ? before.outcome || '' : '');
      const background = { ...s.background, [id]: { id, kind: ev.kind === 'shell' ? 'shell' : 'other', title: String(ev.title || ''), status: ev.status,
        since: before ? before.since : at, pid: Number(ev.pid) || 0, ...(kept ? { outcome: kept } : {}) } };
      const keys = Object.keys(background);
      if (keys.length > 50) for (const k of keys.slice(0, keys.length - 50)) if (background[k].status !== 'running') delete background[k];
      return leftRunning({ ...s, background }, id, ev.status, at, outcome);
    }

    case 'runningInTurn': {
      const count = Number.isFinite(Number(ev.count)) && Number(ev.count) > 0 ? Math.floor(Number(ev.count)) : 0;
      return count === (s.inTurn || 0) ? s : { ...s, inTurn: count };
    }

    case 'permissionSettled': {
      const itemId = s.pending[ev.requestId] ||
        (lastItem(s, (it) => it.kind === 'permission' && it.requestId === ev.requestId) || {}).id;
      if (!itemId) return s;
      const pending = { ...s.pending };
      delete pending[ev.requestId];
      const choice = typeof ev.choice === 'string' && ev.choice ? { choice: ev.choice } : {};
      /* A plan the user kept planning on that brought the conversation back to plan mode (Claude Code). */
      const back = ev.backToPlan === true ? { backToPlan: true } : {};
      const waited = s.pending[ev.requestId] ? { settledAt: at } : {};
      let next = replace(unwait(s, itemId), itemId, { decision: ev.decision, ...choice, ...back, ...waited });
      /* Such a call whose failure came before the user's Deny was settled is marked declined then. */
      const asked = next.items[indexOf(itemId)];
      const call = ACP_ENGINES.has(s.engine) && ev.decision === 'deny' && asked && asked.toolItem ? next.items[indexOf(asked.toolItem)] : null;
      if (call && call.kind === 'tool' && call.state === 'error' && !call.outcome) next = replace(next, call.id, { outcome: 'declined' });
      return settle({ ...next, pending });
    }

    case 'other':
      return onOther(s, ev, at);

    case 'usage': {
      const cost = typeof ev.costUsd === 'number' && isFinite(ev.costUsd) ? ev.costUsd : null;
      const used = typeof ev.contextUsed === 'number' ? ev.contextUsed : s.contextUsed;
      /* A usage event may carry the context window; it is the model's window, over the model list's, the latest one
         counting (`windowFromUsage`): a replay's usage events carry each turn's window as it was then, and a
         conversation the agent loaded before a setting changed keeps the window it was loaded with (listGuessed). */
      const win = typeof ev.contextWindow === 'number' && isFinite(ev.contextWindow) && ev.contextWindow > 0 ? ev.contextWindow : 0;
      s = { ...s, contextUsed: used, retry: null, ...(typeof ev.contextUsed === 'number' ? { callContext: ev.contextUsed } : {}) };
      if (s.ringReset && used > 0 && !s.ringReset.stale.includes(used)) s = { ...s, ringReset: null };
      const parts = usageParts(ev);
      if (parts) s = { ...s, usage: parts };
      const meter = meterOf(s.meter, ev);
      if (meter !== s.meter) s = { ...s, meter };
      if (win && s.model && win !== s.model.contextWindow
        && (!s.turn || !s.turn.modelId || s.turn.modelId === s.model.id)) s = { ...s, model: { ...s.model, contextWindow: win, windowFromUsage: true } };
      if (cost != null) s = { ...s, costUsd: s.costUsd + cost, costKnown: true };
      /* A usage event outside any turn with the window of the newest reply's context, which that reply showed without
         one (an engine that learned the window after its replay), gives that reply its share. */
      if (!s.turn && win && used > 0) {
        const fig = lastItem(s, (it) => it.kind === 'figures');
        if (fig && !(fig.contextWindow > 0) && fig.contextUsed === used) {
          const pct = contextPct(used, win);
          s = replace(s, fig.id, { contextWindow: win, contextPct: pct, text: figuresText({ ...fig, contextWindow: win, contextPct: pct }, s.engine) });
        }
      }
      if (s.turn) {
        /* The model the call itself names, which may differ from the one picked: a picked alias such as "sonnet". */
        const replied = typeof ev.model === 'string' && ev.model.trim() ? oneLine(ev.model.trim(), 200) : '';
        s = {
          ...s,
          turn: {
            ...s.turn,
            contextWindow: win || s.turn.contextWindow,
            ...(win ? { windowGuessed: false } : {}),
            contextUsed: used,
            costUsd: s.turn.costUsd + (cost || 0),
            costKnown: s.turn.costKnown || cost != null,
            ...(replied ? { replyModel: replied } : {}),
            /* Whether the reply came in fast mode, as the Claude engine says on its usage (`fast`). */
            fast: ev.fast === true,
          },
          /* The model the newest reply came from, with the model the conversation was on then and a count that tells
             one reply's from the next, which a Claude Code page's model button names it by until the conversation is
             on another (media/claude-model-name.js). */
          ...(replied ? { served: { model: replied, on: s.turn.modelId || (s.model ? s.model.id : ''), n: ((s.served && s.served.n) || 0) + 1 } } : {}),
        };
        /* The calls made since the last usage came from the reply this usage is of, and take its figures, as on a
           Claude Code page do its rows of words and thinking (awaitsUsage). A cost that comes after that reply's own
           usage, the program's count read as a request was answered or the turn's result, goes on the calls of the
           newest reply (newestCalls()); on a Claude Code page only on the newest of them. */
        const replayed = ev.replayed === true && s.engine === 'claude';
        /* A reopened Claude Code turn's usage (`replayed`) leaves its rows with the model alone: only the delay
           and the model are written over the rows of a reopened conversation. */
        if (replayed) s = { ...s, turn: { ...s.turn, sinceUsage: [] } };
        const since = s.turn.sinceUsage || [];
        const calls = since.length ? since : cost != null && !replayed ? newestCalls(s).slice(s.engine === 'claude' ? -1 : 0) : [];
        if (calls.length) {
          const figures = callFigures(s);
          for (const id of calls) s = replace(s, id, figuresPatch(s, id, figures));
          const made = calls.filter((id) => (s.items[indexOf(id)] || {}).kind === 'tool');
          s = { ...s, turn: { ...s.turn, sinceUsage: [], lastCalls: made, ...(figures.callFacts ? { unwindowed: true } : {}) } };
        }
        s = callShares(s);
      }
      /* A cost counted while a finished compaction leaves the context at 0%, the compaction's own at the end of its turn
         among them, goes on the newest reply's line while it is still the newest (case 'compaction'). */
      if (cost != null && s.ringReset && s.ringReset.line && newestLine(s) === s.ringReset.line) s = emptyLine(s, s.ringReset.line);
      return s;
    }

    case 'retry':
      /* Attempt 0 means the retry has started. */
      if (!(ev.attempt > 0)) return { ...s, retry: null };
      return {
        ...s,
        retry: {
          attempt: ev.attempt || 1,
          waitMs: typeof ev.waitMs === 'number' ? ev.waitMs : 0,
          error: errorText(ev.error, s.engine),
          at,
          /* Of how many attempts, which Claude Code says too; and what Codex says of its reconnects, for its page's
             line in the timeline: whether its server is busy, the details it gave and its own words. */
          ...('maxAttempts' in ev ? { maxAttempts: Number.isFinite(ev.maxAttempts) ? ev.maxAttempts : null } : {}),
          ...(typeof ev.serverBusy === 'boolean' ? { serverBusy: ev.serverBusy } : {}),
          ...(typeof ev.details === 'string' ? { details: ev.details } : {}),
          ...(typeof ev.message === 'string' ? { message: ev.message } : {}),
          /* Why Claude Code or OpenCode retries, and whether it says when the retried request goes out, for the
             page's spinner row and its note under it (media/retry-note.js); and the words of an OpenCode error it
             names no reason for, on one line, which the note ends with. */
          ...(typeof ev.reason === 'string' && ev.reason ? { reason: ev.reason } : {}),
          ...(ev.hears === true ? { hears: true } : {}),
          ...(typeof ev.cause === 'string' && ev.cause.trim() ? { cause: ev.cause.replace(/\s+/g, ' ').trim().slice(0, CAUSE_KEPT) } : {}),
        },
      };

    case 'turnEnd':
      if (s.thinkingTokens != null) s = { ...s, thinkingTokens: null };
      if ((ev.reason === 'aborted' || stuckEnd(ev)) && s.queued.length && DROPS_QUEUE_ON_STOP.has(s.engine)) s = { ...s, queued: [] };
      if (!s.turn) {
        /* The messages waiting for a turn that ended before it began went with it. */
        if (s.loose) s = { ...s, loose: null };
        if (ev.reason !== 'error') return s;
        return append(s, { kind: 'notice', turn: null, at, level: 'error', text: errorText(ev.error, s.engine), ...(installOf(ev.error) ? { install: installOf(ev.error) } : {}) }).s;
      }
      return endTurn(s, ev, at);

    case 'title':
      return { ...s, title: String(ev.title || '') };

    case 'goal':
      return noteAchieved(s, ev.goal, ev.achieved, at);

    /* The transcript holds turns before the first one replayed; `before` is where they end, for history({ before }). */
    case 'earlierHistory':
      if (s.items.length || !Number.isInteger(ev.before) || ev.before < 0) return s;
      return { ...s, earlier: { before: ev.before } };

    /* Steps of an earlier turn the page left out, the event holding them (chat/src/host/step-prune.js): the rows on
       either side of them stay rows of their own, and the first place the view has such steps gets a line saying so
       over the row after them (append), as Claude Code's panel writes "Older steps are not shown" there. */
    case 'stepsLeftOut':
      return { ...s, stepsCut: true, ...(s.stepsNoted ? {} : { stepsNote: true }) };

    case 'ui.agent':
      return ENGINES.includes(ev.engine) && ev.engine !== s.engine ? { ...s, engine: ev.engine } : s;

    /* The model a Claude Code conversation's pick resolves to in the program's model list ('' when the list has no row
       for it), by which the figures name a reply's model (figureModel); rows written before it name the model as it
       resolves (unmarkShown). */
    case 'ui.pick': {
      const to = typeof ev.resolvedModel === 'string' ? oneLine(ev.resolvedModel.trim(), 200) : '';
      if ((s.pickResolved || '') === to) return s;
      s = { ...s, pickResolved: to };
      return s.engine === 'claude' && to && !LONG_MARK.test(to) ? unmarkShown(s, to) : s;
    }

    case 'ui.model': {
      const m = ev.model;
      if (!m || !m.id) return s;
      /* The same model keeps the window the usage events gave it over the one the list has (listGuessed), also under
         another name of it (sameWindowModel), as a replay names the model of its replies. */
      const kept = s.model && sameWindowModel(s.model.id, m.id) && s.model.windowFromUsage ? s.model.contextWindow : 0;
      const model = { id: m.id, name: m.name || '', vendor: m.vendor || '', contextWindow: kept || m.contextWindow || 0, ...(kept ? { windowFromUsage: true } : {}) };
      /* A running turn on this model gets its context window too, which OpenCode learns from the model's first call. */
      const turn = s.turn && (s.turn.modelId === m.id || !s.turn.modelId)
        ? { ...s.turn, modelId: m.id, contextWindow: model.contextWindow || s.turn.contextWindow,
          windowGuessed: kept ? false : model.contextWindow > 0 ? listGuessed(s) : !!s.turn.windowGuessed } : s.turn;
      /* The account stays with the model: the same model with or without its window's mark is one model, as a Claude Code
         conversation names it with the mark while a turn runs and without it between turns, and so is the same model
         named with or without its provider and geography (bareModel). One the agent gave for the
         model now picked (`modelId`, after its switch) stays too, should it come before the pick does. */
      const forIt = s.contextDetail && s.contextDetail.modelId && unmarked(s.contextDetail.modelId) === unmarked(m.id);
      const moved = s.model && unmarked(s.model.id) !== unmarked(m.id) && bareModel(s.model.id) !== bareModel(m.id) && !forIt;
      return { ...s, model, turn, ...(moved ? { contextDetail: null } : {}) };
    }

    case 'queue': {
      const items = (Array.isArray(ev.items) ? ev.items : []).filter((q) => q && typeof q.id === 'string' && q.id).slice(0, 50)
        .map((q) => {
          const told = relayOf(q.text);
          /* A supervisor's message for the user, which is not words the user typed (the page offers it no Edit message). */
          const sup = told ? null : supervisorOf(q.text);
          /* Its words alone, as the message it becomes shows them: without the first line that names the sender or the
             supervisor. */
          const words = told && told.sender ? told.body : sup ? splitEnd(sup.body)[0] : splitEnd(String(q.text == null ? '' : q.text))[0];
          return { id: q.id.slice(0, 200), text: clip(words, 4000), mine: q.mine !== false,
            ...(told && told.notice ? { notice: told.notice } : {}), ...(told && told.sender ? { sender: told.sender } : {}),
            ...(sup ? { supervisor: { sourceId: sup.sourceId, sessionId: sup.sessionId, title: sup.title } } : {}),
            ...(attachmentsOf(q.attachments).length ? { attachments: attachmentsOf(q.attachments) } : {}) };
        });
      const paused = ev.paused === 'interrupted';
      return { ...s, agentQueue: items.length || paused ? { items, paused } : null };
    }

    case 'ui.reviewed': {
      const itemId = s.pending[ev.requestId] || (lastItem(s, (it) => it.kind === 'permission' && it.requestId === ev.requestId) || {}).id;
      const item = itemId ? s.items[indexOf(itemId)] : null;
      const diff = s.diffs[ev.requestId];
      if (!item || !diff || typeof ev.after !== 'string') return s;
      const change = changeOfTexts(diff.path || (item.request && item.request.path), diff.before, ev.after, s.engine);
      let next = replace(s, itemId, { change });
      const call = item.toolItem ? s.items[indexOf(item.toolItem)] : lastItem(s, (it) => it.permissionItem === itemId);
      /* The call is marked `reviewed`: its row waits for the result to show its change (claude-row-waits.js answered). */
      if (call && call.id) next = replace(next, call.id, { change, reviewed: true });
      return next;
    }

    /* A message that no turn will take up: its row goes. */
    case 'userMessageWithdrawn': {
      const w = withdrawnOf(s, ev);
      if (!w) return s;
      if (w.kind === 'held') return unhold(s, w.id);
      if (w.kind === 'queued') return { ...s, queued: s.queued.filter((q) => q.id !== w.id) };
      if (w.kind === 'shown') return replace(s, w.id, { hidden: true });
      return replace({ ...s, sending: s.sending.filter((x) => x.id !== w.id) }, w.id, { sending: false, hidden: true });
    }

    case 'sendWait': {
      const reason = ev.reason === 'stale' || ev.reason === 'elsewhere' || ev.reason === 'left' ? ev.reason : '';
      if (!reason) return s.sendWait ? { ...s, sendWait: null } : s;
      return { ...s, sendWait: { reason, waitsFor: ['turn', 'answer'].includes(ev.waitsFor) ? ev.waitsFor : '', canSwitch: ev.canSwitch === true,
        where: oneLine(String(ev.where || ''), 120), ...(reason === 'elsewhere' && ev.openHere === true ? { openHere: true } : {}) } };
    }

    case 'ui.heldActions': {
      const ids = (Array.isArray(ev.messageIds) ? ev.messageIds : []).filter((x) => typeof x === 'string' && x).map((x) => x.slice(0, 200)).slice(0, MAX_HELD);
      return { ...s, heldActions: ids.length ? { ids, sendNow: ev.sendNow === true, ...(ev.sendOne === true ? { sendOne: true } : {}) } : null };
    }

    case 'ui.sending': {
      /* Claude Code gives a message back only once the model answers it, which a provider that fails puts off through
         its retries: the page shows the message as it sends it, as the Claude Code panel does. Codex's page shows a new
         conversation's first message while it creates the chat, with Starting chat; a command (/...) is not shown, as
         Codex gives it back in other words. */
      const text = String(ev.text || '');
      const codexFirst = s.engine === 'codex' && !/^\s*\//.test(text) && !s.items.some((i) => i.kind === 'user');
      if ((s.engine !== 'claude' && !codexFirst) || !text.trim()) return s;
      /* A notice, a message from another conversation or a hand-off sent from the box is drawn as it will be once it
         comes back; `sending` keeps the words as sent, which that message is matched by. */
      const told = relayOf(text);
      const row = told && told.notice ? { kind: 'aside', label: told.notice.label, text: told.notice.text, system: true, raw: told.notice.raw }
        : told ? { kind: 'user', text: told.body, sender: told.sender } : { kind: 'user', text };
      const r = append({ ...s, lastAt: at }, { ...row, turn: s.turn ? s.turn.id : null, at, sending: true });
      const sending = [...(s.sending || []), { id: r.id, text }];
      if (s.turn) return { ...r.s, sending, turnBy: 'user' };
      return { ...r.s, sending, loose: { ids: [...(s.loose ? s.loose.ids : []), r.id], by: 'user' } };
    }

    case 'ui.cleared': {
      /* The new session opened by a /clear with words after it (src/host/claude-clear.js), as the Claude Code panel
         shows it: the /clear you typed as your message, then its note, which says the words were not sent (`note`).
         The /clear went to no program and belongs to no turn. Both carry `cleared`. */
      const note = oneLine(String(ev.note || '').trim(), 300);
      if (!note) return s;
      const words = String(ev.words || '').trim();
      if (words) s = append({ ...s, lastAt: at }, { kind: 'user', turn: null, at, text: clip(`/clear ${words}`), command: true, cleared: true }).s;
      return append({ ...s, lastAt: at }, { kind: 'other', turn: null, at, otherKind: 'localCommand', title: note, text: note, detail: '', state: 'done', doneAt: at,
        noteForm: 'note', cleared: true }).s;
    }

    case 'ui.unsent': {
      /* A message the page could not send goes back to the box: its row goes, or its copy in the queue (ui.queued). */
      const si = queuedIndex(s.sending || [], String(ev.text || ''));
      if (si < 0) {
        const qi = queuedIndex(s.queued, String(ev.text || ''));
        return qi < 0 ? s : { ...s, queued: [...s.queued.slice(0, qi), ...s.queued.slice(qi + 1)] };
      }
      const id = s.sending[si].id;
      return replace({ ...s, sending: [...s.sending.slice(0, si), ...s.sending.slice(si + 1)] }, id, { sending: false, hidden: true });
    }

    case 'ui.queued': {
      /* Codex's queue comes from Codex (`queue` events). */
      if (s.engine === 'codex') return s;
      const text = String(ev.text || '');
      const images = Math.max(0, Math.floor(Number(ev.images) || 0));
      const selections = Math.max(0, Math.floor(Number(ev.selections) || 0));
      const documents = Math.max(0, Math.floor(Number(ev.documents) || 0));
      if (!text.trim() && !images && !selections && !documents && !attachmentsOf(ev.attachments).length) return s;
      const qseq = s.qseq + 1;
      const from = supervisorOf(text);
      const peer = from ? null : senderOf(text);
      /* `sent` keeps the whole text, to match the userMessage that brings it back. */
      const q = from ? { id: `q${qseq}`, text: from.body, sent: text, supervisor: { sourceId: from.sourceId, sessionId: from.sessionId, title: from.title }, at }
        : peer ? { id: `q${qseq}`, text: peer.body, sent: text, sender: { sourceId: peer.sourceId, sessionId: peer.sessionId, title: peer.title }, at }
          : splitEnd(text)[0] !== text ? { id: `q${qseq}`, text: splitEnd(text)[0], sent: text, at } : { id: `q${qseq}`, text, at };
      /* A notice or a hand-off says what it is, for its row to be drawn as it will be once it comes back. */
      const told = from ? null : relayOf(text);
      if (told && told.notice) { q.notice = told.notice; q.sent = text; delete q.sender; }
      if (told && told.sender && !peer) { q.sender = told.sender; q.text = told.body; q.sent = text; }
      if (images) q.images = images;
      if (documents) q.documents = documents;
      if (selections) q.selections = selections;
      const attached = attachmentsOf(ev.attachments);
      if (attached.length) q.attachments = attached;
      return { ...s, qseq, queued: [...s.queued, q] };
    }

    /* What a Claude Code program took back when its model refused and it ran the turn again on a fallback model
       (src/engines/claude/mapper.js `retracted`): the rows of the replies it names and of the calls it names leave the
       page, as Claude Code's panel takes those messages out of its transcript. Only a Claude Code conversation sends it. */
    case 'retracted': {
      const replies = new Set(Array.isArray(ev.replyIds) ? ev.replyIds.filter((x) => typeof x === 'string' && x) : []);
      const tools = new Set(Array.isArray(ev.toolIds) ? ev.toolIds.filter((x) => typeof x === 'string' && x) : []);
      if (!replies.size && !tools.size) return s;
      let out = s;
      for (const it of s.items) {
        if (!it || it.hidden === true) continue;
        const ofReply = !!it.replyId && replies.has(it.replyId) && (it.kind === 'text' || it.kind === 'reasoning' || it.kind === 'tool');
        const ofCall = it.kind === 'tool' && !!it.toolId && tools.has(it.toolId);
        if (ofReply || ofCall) out = replace(out, it.id, { hidden: true });
      }
      return out;
    }

    default:
      return s;
  }
}

function reduceAll(events, state, now) {
  return inBatch(state || initialState(), (s) => {
    for (const ev of events) s = reduce(s, ev, now);
    return s;
  });
}

/* ---------- a saved session ---------- */

function partsText(parts) {
  if (!Array.isArray(parts)) return String(parts == null ? '' : parts);
  return parts.map((p) => (p.type === 'text' ? p.text : p.type === 'image' ? '[image]' : '')).join('\n');
}

/*
 * Rebuilds the view from a conversation's history records (contracts.js SessionRecord), as if its events had just happened.
 * A user message with text starts a turn; tool results also come in user messages, and those stay in the turn
 * before. Restored turns end at their last message or usage record. `modelInfo(providerId, modelId)` may give the
 * context window for the ctx figures.
 */
function fromRecords(records, opts = {}) {
  const lookup = typeof opts.modelInfo === 'function' ? opts.modelInfo : () => null;
  const setModel = (s, providerId, modelId) => {
    if (!modelId) return s;
    const info = lookup(providerId, modelId) || { id: modelId, contextWindow: 0 };
    return reduce(s, { type: 'ui.model', model: info });
  };
  return inBatch(initialState(), (s) => replay(s, records, setModel));
}

function replay(s, records, setModel) {
  let lastAt = 0;
  let n = 0;
  for (const r of Array.isArray(records) ? records : []) {
    if (!r || typeof r !== 'object') continue;
    const at = typeof r.at === 'number' ? r.at : r.kind === 'meta' ? r.createdAt : lastAt;
    switch (r.kind) {
      case 'meta':
        s = setModel(s, r.providerId, r.modelId);
        if (r.title) s = reduce(s, { type: 'title', title: r.title });
        break;
      case 'model':
        s = setModel(s, r.providerId, r.modelId);
        break;
      case 'title':
        s = reduce(s, { type: 'title', title: r.title });
        break;
      case 'usage': {
        const used = (r.input || 0) + (r.output || 0) + (r.cacheRead || 0) + (r.cacheWrite || 0);
        s = reduce(s, { type: 'usage', input: r.input, output: r.output, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, contextUsed: used, costUsd: r.costUsd }, at);
        break;
      }
      case 'message': {
        const msg = r.message || {};
        const blocks = Array.isArray(msg.content) ? msg.content : [];
        if (msg.role === 'user') {
          for (const b of blocks) {
            if (b.type === 'toolResult') {
              s = reduce(s, { type: 'toolResult', id: b.toolUseId, content: partsText(b.content), isError: !!b.isError, at });
            }
          }
          const words = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
          const images = blocks.filter((b) => b.type === 'image').length;
          if (words || images) {
            if (s.turn) s = reduce(s, { type: 'turnEnd', turnId: s.turn.id, reason: 'endTurn', at: lastAt });
            s = reduce(s, { type: 'turnStart', turnId: `h${++n}`, at });
            const note = images ? `[${images} image${images > 1 ? 's' : ''}]` : '';
            s = reduce(s, { type: 'userMessage', text: [words, note].filter(Boolean).join('\n'), at });
          }
        } else if (msg.role === 'assistant') {
          for (const b of blocks) {
            if (b.type === 'reasoning') s = reduce(s, { type: 'reasoning', delta: b.text || '' }, at);
            else if (b.type === 'text') s = reduce(s, { type: 'text', delta: b.text || '' }, at);
            else if (b.type === 'toolUse') s = reduce(s, { type: 'toolCall', id: b.id, name: b.name, input: b.input, at });
          }
        }
        break;
      }
      default:
        break;
    }
    if ((r.kind === 'message' || r.kind === 'usage') && at > lastAt) lastAt = at;
  }
  if (s.turn) s = reduce(s, { type: 'turnEnd', turnId: s.turn.id, reason: 'endTurn', at: lastAt });
  return s;
}

/* ---------- what the page gets ---------- */

/* Oldest first, each with the item it is drawn on. */
function backgroundOf(s) {
  const out = [];
  for (const c of Object.values(s.children)) {
    if (c.status === 'running') out.push({ kind: 'subagent', id: c.childId, title: c.title || 'Subagent', since: c.since || 0, detail: c.last || '', itemId: c.host || '' });
  }
  for (const b of Object.values(s.background)) {
    if (b.status === 'running') out.push({ kind: 'shell', id: b.id, title: b.title || 'command', since: b.since || 0, detail: b.pid ? `process ${b.pid}` : '', itemId: toolItemOf(s, b.id) || '' });
  }
  return out.sort((a, b) => a.since - b.since);
}

/* What a finished compaction's event says of it (src/engines/contract.js compaction): `trigger` 'manual' or 'auto',
   `preTokens` and `postTokens`, the context before and after, and `detail`, those words for the page, such as
   "manual · from 61.2k tokens". */
function compactionFacts(ev) {
  const out = {};
  const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : 0);
  if (ev.trigger === 'manual' || ev.trigger === 'auto') out.trigger = ev.trigger;
  if (n(ev.preTokens)) out.preTokens = n(ev.preTokens);
  if (n(ev.postTokens)) out.postTokens = n(ev.postTokens);
  /* The size in whole thousands, as Claude Code's panel writes it: "from 61k tokens". */
  const k = out.preTokens ? Math.round(out.preTokens / 1000) : 0;
  const detail = [out.trigger || '', k > 0 ? `from ${k}k tokens` : ''].filter(Boolean).join(' · ');
  if (detail) out.detail = detail;
  return out;
}

/* The figures of the latest turn that ended, or null. */
function lastFigures(s) {
  for (let i = s.items.length - 1; i >= 0; i--) if (s.items[i] && s.items[i].kind === 'figures') return s.items[i];
  return null;
}

function head(s) {
  const window = s.model ? s.model.contextWindow || 0 : 0;
  const waits = waitingIds(s);
  const waited = turnWaits(s);
  /* Questions left in a reply wait for the user once the turn is over: they count as one open request each, so that
     the page chimes for a question in place of the turn's end. */
  const asking = openAsks(s);
  const asked = s.turn ? 0 : asking;
  /* A message the page sent to a Claude Code conversation that runs no turn, before the conversation has it: the page is
     busy from the moment it sends, as the Claude Code panel is, since the message can take a while to reach the
     program (a conversation host busy listing, a program that starts). */
  const sendingNow = s.status === 'idle' && !s.turn && s.engine === 'claude' && (s.sending || []).length > 0;
  /* Such a message sent while a request waits with no turn running: the conversation still waits for the request's
     answer, and runs from the moment the message goes (runs()). */
  const sent = !s.turn && s.engine === 'claude' && (s.sending || []).length > 0;
  /* A Codex conversation gives the user's message back before the turn that answers it starts (its userMessage, then
     turnStart), and the message belongs to that turn (loose): its page is busy from the moment the message comes back,
     as a Claude Code page is from the moment it sends, so that the message and the turn's working line come in the same
     update rather than in two that a slow machine draws a frame apart, the message first at rest. A goal's objective
     given as a message (Sent as goal) is not such a message: Codex starts the goal's turn by itself or not at all. */
  const next = s.engine === 'codex' && s.status === 'idle' && !s.turn && s.loose && s.loose.by === 'user'
    ? s.loose.ids.map((id) => s.items[indexOf(id)]).find((it) => it && it.kind === 'user' && !it.hidden && !it.sending && !it.goal) || null : null;
  const sentAt = sent ? (s.items[indexOf(s.sending[0].id)] || {}).at || null : next ? next.at || null : null;
  return {
    status: sendingNow || next ? 'working' : s.status,
    sending: sendingNow,
    /* Whether the conversation runs (runs()): what makes its page busy, its message box queue and Esc stop the turn. */
    runs: runs(s),
    title: s.title,
    model: s.model ? { id: s.model.id, name: s.model.name, short: shortModel(s.model.id) } : null,
    ...(s.served && s.served.model ? { served: { model: s.served.model, on: s.served.on || '', n: s.served.n || 0 } } : {}),
    contextUsed: s.contextUsed,
    contextWindow: window,
    contextPct: s.contextUsed > 0 ? contextPct(s.contextUsed, window) : null,
    contextText: s.contextUsed ? `${fmtTokens(s.contextUsed)}${window ? ` of ${fmtTokens(window)}` : ''} tokens` : '',
    contextBreakdown: breakdownText(s.usage, s.contextUsed),
    contextDetail: s.contextDetail || null,
    ...(s.ringReset ? { contextReset: true } : {}),
    compactAt: s.meter ? s.meter.compactAt : null,
    compactSource: s.meter ? s.meter.compactSource : '',
    windowFrom: s.meter ? s.meter.windowFrom || null : null,
    reasoning: s.meter ? s.meter.reasoning : null,
    totals: s.meter ? s.meter.totals : null,
    lastCall: s.meter ? s.meter.lastCall : null,
    costUsd: s.costKnown ? s.costUsd : null,
    costText: s.costKnown ? fmtCost(s.costUsd) : '',
    queued: s.queued,
    agentQueue: s.agentQueue || null,
    held: (s.held || []).map(({ full, ...row }) => row),
    heldActions: s.heldActions || null,
    sendWait: s.sendWait || null,
    retry: s.retry,
    turnStartedAt: s.turn ? s.turn.startedAt : sentAt,
    /* How long the running turn waited for the user and since when it waits (turnWaits()). */
    turnWaitedMs: waited.ms,
    turnWaitingSince: waited.since,
    thinkingTokens: s.turn && s.thinkingTokens != null ? s.thinkingTokens : null,
    pending: waits.length + asked,
    /* How many of the questions an agent left in its reply still wait for the user's next message. */
    asking,
    background: backgroundOf(s),
    ...(s.turn && s.inTurn > 0 ? { runningInTurn: s.inTurn } : {}),
    /* A question that asks to approve a tool's call waits as a permission request does. */
    waitingFor: waits.some((id) => { const it = s.items[indexOf(id)] || {}; return it.kind === 'question' && !it.approval; }) || (!waits.length && asked) ? 'question' : 'permission',
    /* Each request that waits and the chime it plays, for a Codex conversation's, which chimes for the new ones alone. */
    waits: waits.map((id) => ({ id, chime: chimeOf(s.items[indexOf(id)] || {}, s.engine) })),
    byMessage: s.turnBy === 'message' || s.turnBy === 'notice',
    /* A Codex conversation's latest turn began with a notice of Agent Tower's, and no one else's message or the user's. */
    ...(s.turnBy === 'notice' ? { byNotice: true } : {}),
    /* The latest turn is over and answered with quiet replies only (its figures' `quiet`). */
    /* A Codex conversation chimes for a turn whatever its reply, so it never ends quiet. */
    quietEnd: s.engine !== 'codex' && !s.turn && lastFigures(s) !== null && lastFigures(s).quiet === true,
    earlier: !!s.earlier,
    /* The agent's program quit while the latest turn ran: { at, turn, by, details, open?, end?, failed?, output? } for the page's box over
       the log. */
    exited: s.exited || null,
  };
}

/* The chime a waiting request plays: 'question' for one the user answers in words, 'permission' for one that asks to
   approve. A Codex conversation's by the request it came from: one of requestUserInput, the
   question that asks to approve an MCP tool's call too, is a question, and an MCP server's form or an approval is not. */
function chimeOf(it, engine) {
  if (it.kind !== 'question') return 'permission';
  if (engine === 'codex' && it.source) return it.source === 'requestUserInput' ? 'question' : 'permission';
  return it.approval ? 'permission' : 'question';
}

function toView(s) {
  return { items: s.items, head: head(s) };
}

/* Items of `next` that are new or differ from `prev`, in display order. */
function changedItems(prev, next) {
  const before = prev ? prev.items : [];
  const out = [];
  for (let i = 0; i < next.items.length; i++) if (before[i] !== next.items[i]) out.push(next.items[i]);
  return out;
}

/** Whether `text` is a quiet reply (QUIET). */
const isQuietReply = (text) => QUIET.test(String(text == null ? '' : text));

/* ---------- the rows events make ---------- */

/* The kinds of item that are steps, the work between the messages and replies; every other kind is of those. */
const STEP_KINDS = new Set(['tool', 'reasoning', 'permission', 'question', 'dialog', 'subagent']);

/*
 * { prompts, steps, rows }: the items the view that reduceAll() builds from `events` has on a page of `engine`, each a
 * row the page draws (media/chat.js upsert), a hidden one too, counted from the events without building the view,
 * which takes a few hundred times as long (src/host/turn-pages.js counts a long conversation's rows with it). `rows`
 * are all of them. `steps` are the rows of STEP_KINDS: the calls, the runs of thinking, the requests (permissions,
 * questions and dialogs) and the rows of subagents, which Claude Code's panel leaves out first once a long
 * conversation has too many; `prompts` the others, the rows the panel keeps: your messages and what is drawn as a
 * message, the runs of reply text, the notices of a turn and of its end, its figures, the agent's own rows (`other`),
 * the asides and the compactions. The line over the first row after steps left out (OLDER_STEPS) is one of `rows` and
 * of neither kind, as the panel draws its own line there among the rows it keeps, a message of neither kind.
 *
 * It follows reduce() case by case: a text or thinking delta extends the row before it while that row is of its kind,
 * phase and reply; a turn that ends, by its turnEnd or by the next turnStart, adds its figures and, where endTurn()
 * has one, its notice; a call's result, a subagent's step and a question make a row only where reduce() finds no row of
 * their call before them. Where reduce() looks at the rows it has (a message given again under the id of one shown, a
 * task's end that takes the place of its turn's own line), the events before say what those rows are.
 *
 * With `byTurn` it also gives each turn's rows, those of the events from its turnStart to the next one's (`turns`, one
 * for each turnStart, in order) and the rows of the events before the first (`head`), each { prompts, steps, rows }:
 * the figures and the notice of a turn that the next turnStart ends are that turn's.
 */
function rowKinds(events, engine = 'opencode', byTurn = false) {
  const e = ENGINES.includes(engine) ? engine : 'opencode';
  let prompts = 0;
  let steps = 0;
  let rows = 0;
  const head = { prompts: 0, steps: 0, rows: 0 };
  const spans = [];
  let span = head;
  /* The turn in progress, by its count; 0 while none. */
  let turn = 0;
  let turns = 0;
  /* What the last row is where a delta or the next message looks at it: { kind, phase, reply, closed, timed } for a
     run of text or thinking, { kind: 'own', origin } for a turn's own line; null for any other row. */
  let last = null;
  /* Rows came before any turn, which the next one takes. */
  let loose = false;
  /* Steps were left out (stepsLeftOut): the first such place gets its line over the next row but a turn's figures. */
  let noteDue = false;
  let noted = false;
  let hidden = new Set();
  const tools = new Set();
  const children = new Map();
  const others = new Set();
  const shown = new Set();
  const held = new Set();
  let compacting = false;
  /* The words of the last user row and the turn it is in (0 before any), for a message a hook blocked. */
  let lastUser = null;

  const row = (kind, at = null) => {
    if (noteDue && kind !== 'figures') { rows++; span.rows++; noteDue = false; noted = true; }
    if (STEP_KINDS.has(kind)) { steps++; span.steps++; } else { prompts++; span.prompts++; }
    rows++;
    span.rows++;
    last = at;
  };
  /* A row a message makes, which before any turn the next one takes: a user row with its words and the id it is shown
     under, or (`text` null) an aside or a notice. */
  const messageRow = (text, id = '') => {
    row(text === null ? 'aside' : 'user');
    if (text !== null) lastUser = { text: String(text).trim(), turn };
    if (id) shown.add(id);
    if (!turn) loose = true;
  };
  const startTurn = () => {
    turn = ++turns;
    hidden = new Set();
    if (lastUser && lastUser.turn === 0) lastUser = { ...lastUser, turn };
  };
  const ensureTurn = () => { if (!turn) { startTurn(); loose = false; } };
  const endTurn = (ev) => {
    /* A notice, or the grey line after a reply its program's exit cut short (endTurn's cutWords). */
    if (endsWithNotice(ev, e) || (ev.reason === 'error' && exitOf(ev.error, e))) row('notice');
    row('figures');
    turn = 0;
    last = null;
  };
  const messageRows = (ev) => {
    const text = String(ev.text || '');
    const mid = typeof ev.messageId === 'string' && ev.messageId ? ev.messageId.slice(0, 200) : '';
    if (ev.synthetic === true) {
      if (ev.hook === true && ev.origin === 'stop-hook') {
        if (turn && last && last.kind === 'text') last = { ...last, closed: true };
        return;
      }
      if (typeof ev.origin === 'string' && ORIGIN_NOTES[ev.origin]) {
        const own = !!turn && !!last && last.kind === 'own' && (!last.origin || last.origin === ev.origin);
        if (ev.origin === 'task-notification') {
          if (ev.noLine === true) return;
          const task = taskNoticeOf(text);
          if (task && task.result && e !== 'claude') messageRow(task.result);
          else if (own) { last = null; return; }
          messageRow(null);
          return;
        }
        if (ev.origin === 'scheduled' && e === 'claude' && mid && shown.has(mid)) return;
        /* An event and a subagent's words are drawn with no id of the message's. */
        messageRow(ev.origin === 'event' ? null : text, ['event', 'subagent-report', 'subagent-message'].includes(ev.origin) ? '' : mid);
        return;
      }
      if (text.startsWith(NOTICE_HEAD)) {
        const [said, after] = splitEnd(text);
        const { jobs, other } = jobResults(said);
        for (const j of jobs) messageRow(String(j.result || ''));
        if (other || !jobs.length) messageRow(null);
        if (after) messageRows({ type: 'userMessage', text: after, messageId: ev.messageId });
        return;
      }
      if (ev.hook === true && text.trim()) messageRow(null);
      return;
    }
    const [said, after] = splitEnd(text);
    if (after && ev.held !== true) {
      messageRows({ ...ev, text: said, messageId: '' });
      messageRows({ ...ev, text: after });
      return;
    }
    /* Held, it is no row until a turn takes it up; held again once taken up, it is in the log already. */
    if (ev.held === true && mid) { if (!shown.has(mid)) held.add(mid); return; }
    const wasHeld = !!mid && held.delete(mid);
    const task = taskNoticeOf(said);
    if (task) {
      if (task.result && e !== 'claude') messageRow(task.result);
      messageRow(null);
      return;
    }
    const id = mid && ev.ownId !== true ? mid : '';
    if (id && !wasHeld && e !== 'codex' && shown.has(id)) return;
    /* A notice another extension sent is drawn as an aside, under no id of the message's. */
    const notice = !!noticeParts(said);
    messageRow(notice ? null : said, notice ? '' : id);
  };
  const deltaRows = (kind, ev) => {
    const reply = replyIdOf(ev);
    const timed = kind === 'reasoning' && Number.isFinite(ev.durationMs) && ev.durationMs >= 0;
    if (!ev.delta) {
      if (kind !== 'reasoning' || !timed) return;
      if (turn && last && last.kind === 'reasoning' && !last.timed) { last = { ...last, timed: true }; return; }
      if (ev.durationMs < THOUGHT_SHOWN_MS) return;
      ensureTurn();
      row('reasoning', { kind, phase: '', reply, closed: false, timed: true });
      return;
    }
    ensureTurn();
    const phase = kind === 'text' ? phaseOf(ev) : '';
    if (last && last.kind === kind && last.phase === phase && !last.closed && (!reply || !last.reply || last.reply === reply)) {
      if (timed) last = { ...last, timed: true };
      return;
    }
    if (last && last.closed && !String(ev.delta).replace(/^\n+/, '')) return;
    row(kind, { kind, phase, reply, closed: false, timed });
  };

  for (const ev of Array.isArray(events) ? events : []) {
    const t = ev && typeof ev.type === 'string' ? ev.type : '';
    switch (t) {
      case 'turnStart': {
        if (turn) endTurn({ reason: 'endTurn' });
        span = { prompts: 0, steps: 0, rows: 0 };
        spans.push(span);
        const wasLoose = loose;
        loose = false;
        startTurn();
        last = null;
        const origin = ev.unsolicited === true && typeof ev.origin === 'string' && ORIGIN_NOTES[ev.origin] ? ev.origin : '';
        if (ev.unsolicited === true && !wasLoose && ev.origin !== 'notice' && ownTurnNote(e, origin)) row('notice', { kind: 'own', origin });
        break;
      }
      case 'turnEnd':
        if (turn) endTurn(ev);
        else {
          loose = false;
          if (ev.reason === 'error') row('notice');
        }
        break;
      case 'userMessage':
        messageRows(ev);
        break;
      case 'userMessageWithdrawn':
        if (typeof ev.messageId === 'string') held.delete(ev.messageId);
        break;
      case 'text':
      case 'reasoning':
        deltaRows(t, ev);
        break;
      case 'toolCall':
        ensureTurn();
        if (e === 'claude' && HIDDEN_TOOLS.has(ev.name)) { hidden.add(ev.id); break; }
        row('tool');
        tools.add(ev.id);
        break;
      case 'toolResult':
        if ((turn && hidden.has(ev.id)) || tools.has(ev.id)) break;
        row('tool');
        tools.add(ev.id);
        break;
      case 'permission':
        if (!turn && !(e === 'claude' || subagentOf(ev))) ensureTurn();
        row('permission');
        break;
      case 'question': {
        if (!turn && !(e === 'claude' || subagentOf(ev))) ensureTurn();
        const named = typeof ev.toolId === 'string' && ev.toolId && tools.has(ev.toolId);
        if (!named && turn && asksAlone({ engine: e }, ev)) {
          row('tool');
          tools.add(typeof ev.toolId === 'string' && ev.toolId ? ev.toolId : `ask:${String(ev.requestId || '')}`);
        }
        row('question');
        break;
      }
      case 'dialog':
        ensureTurn();
        row('dialog');
        break;
      case 'compaction':
        if (!['running', 'completed', 'failed', 'cancelled'].includes(ev.status)) break;
        if (!compacting) row('compaction');
        compacting = ev.status === 'running';
        break;
      case 'subagent': {
        const id = typeof ev.childId === 'string' ? ev.childId : '';
        if (!id) break;
        if (ev.sent === true) { row('subagent'); break; }
        const c = children.get(id) || { toolId: '', drawn: false };
        if (typeof ev.toolId === 'string' && ev.toolId) c.toolId = ev.toolId;
        if (!c.drawn) {
          c.drawn = true;
          if (!(c.toolId && tools.has(c.toolId))) row('subagent');
        }
        children.set(id, c);
        break;
      }
      case 'other': {
        const kind = String(ev.kind || '');
        if (kind === 'hook/completed' || !oneLine(ev.title || kind || 'Event', 300)) break;
        const id = typeof ev.id === 'string' ? ev.id : '';
        const blocked = kind === 'promptBlocked' && ev.detail && typeof ev.detail.prompt === 'string' ? ev.detail.prompt.trim() : '';
        if (blocked && !(id && others.has(id)) && !(lastUser && lastUser.turn === turn && lastUser.text === blocked)) {
          row('user');
          lastUser = { text: blocked, turn };
        }
        if (id && others.has(id)) break;
        row('other');
        if (id) others.add(id);
        break;
      }
      case 'stepsLeftOut':
        last = null;
        if (!noted) noteDue = true;
        break;
      default:
        break;
    }
  }
  return byTurn ? { prompts, steps, rows, head, turns: spans } : { prompts, steps, rows };
}

module.exports = {
  WAKEUP_LINE,
  installOf,
  sentAttachments,
  isQuietReply,
  rowKinds,
  initialState,
  reduce,
  reduceAll,
  inBatch,
  fromRecords,
  head,
  runs,
  withdrawnOf,
  toView,
  changedItems,
  statusOf,
  fmtDuration,
  fmtCost,
  fmtTokens,
  shortModel,
  figuresText,
  showsDuration,
  figureModel,
  summarizeInput,
  HIDDEN_TOOLS,
  errorText,
  exitOf,
  formFields,
  formContent,
  changeOf,
  changeOfTexts,
  lineOps,
  todosOf,
  fileOf,
  supervisorOf,
  senderOf,
  crossSessionOf,
  taskNoticeOf,
  handoffOf,
  jobResults,
  agentMessageOf,
};
