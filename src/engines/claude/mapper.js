// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's stream-json messages as the AgentEvents of src/engines/contract.js.
 *
 * With --include-partial-messages the program sends each model call twice over: as stream_event deltas while it
 * streams, and as one assistant message per content block once the block is complete. Text and reasoning come from
 * the deltas, so they show as they arrive; a block whose message streamed no deltas (a program run without that
 * option, a reply the program made up itself) comes from the assistant message instead, as do tool calls, whose whole
 * input only the assistant message has. Each text, reasoning and toolCall event carries `at`, when it came, and
 * `replyId`, the model's reply it is part of: the message.id of the model call, which message_start names for the
 * deltas that follow it in the same thread and each assistant message of that call repeats, as Claude Code's panel
 * tells one reply from the next. A text block of the main thread's whose words streamed ends with a `textEnd` of its
 * reply at its content_block_stop, as Claude Code's panel draws the block whole then: the tool call that follows comes
 * only once its whole input has streamed, and the page need not hold the reply's last paragraph back until then. A
 * subagent's text block and a text that came whole give none.
 *
 * A subagent's messages carry the id of the tool call that started it in parent_tool_use_id; they become `subagent`
 * events of that call, titled by the call's description. A subagent the program runs in the background answers its
 * call at once; it stays running until its task's notification, whose summary (its report) the `done` event carries.
 * One the call waited for ends with its call's result, whose report (subagent-report.js callReport()) its `done` event
 * carries. A report a subagent hands back as a message (subagent-report) is the summary of its end: of the end to come
 * while it runs, and of an end sent again with it once it ended with no report or another one.
 * A subagent's events other than its steps carry its tokens so far, its own transcript and its model where they are
 * known, when its call was made and when the event happened (subagent-data.js), and a running one has an event of its
 * own each time its tokens change and once its transcript is known. A subagent's messages begin no turn: one in the background goes on after the turn that started it has ended, and as
 * in Claude Code's own panel that turn is over once its result has come, the subagent showing as work left running.
 * Its steps then come between turns, and what began them does not change: the turn the program begins next starts
 * when the program says it starts (see below).
 *
 * What the conversation leaves running or scheduled (background.js) becomes `background` events, for commands and
 * monitors in the background and for `claude --bg` sessions, and `pending` events, the whole list of what it still
 * waits for (src/engines/contract.js PendingItem), sent when the list changes; pendingNow() gives the list as it stands,
 * for the conversation to send once its program has started, and later lists are sent as they differ from it. A
 * scheduled prompt that fires shows as a command_lifecycle message with a
 * wakeup_source, which the conversation passes on here as well. check() reads the records of `claude --bg` sessions again (`jobs`, background.js
 * createJobs()); without `jobs` they are not followed. A command or a subagent that has run in the foreground for a few
 * seconds becomes a task of the program (task_started with is_backgrounded false), and a `foreground` event names its
 * call: from then until the call's result the conversation's runInBackground() can move it to the background.
 *
 * A permission request carries what allowing the call in the project grants (allowSessionOf()), from the program's
 * permission_suggestions: the rules and folders, and the settings file they are kept in; or, when the program suggests
 * nothing, that there is no such answer (offersAllowSession()).
 *
 * Every turn ends with a result message, which carries the stop reason, the whole session's cost so far and the
 * figures of each model; its usage event has what the turn cost beyond what costReport() gave of it while it ran.
 * The program also begins turns on its own, and is reported as a turnStart with
 * `unsolicited: true` and, where it says what began it, the `origin` a replayed transcript gives (history.js):
 *   - another conversation's message (peer) and a subagent's report handed back (subagent-report) come as a replayed
 *     user message marked isSynthetic with an `origin`; it begins the turn, as the userMessage syntheticMessage() makes;
 *   - what a subagent tells the conversation while it runs (subagent-message, its SendMessage to the main conversation)
 *     comes the same way; such a message, or another conversation's, that the program takes up while a turn runs is
 *     replayed where the model reads it, after the tool results it came with, and goes into that turn, at the time it
 *     came; a replay seen before (its uuid) is not given again;
 *   - a scheduled prompt that fires (scheduled) comes as a command_lifecycle message with a wakeup_source and no text:
 *     its prompt comes from the record the program writes to the transcript when it starts on that prompt, read back
 *     from the transcript's end (onStarted()); until that record is there, it is the prompt the CronCreate or
 *     ScheduleWakeup call that set it gave, found by what fired;
 *   - a background task that ended (task-notification) comes as a task_notification system message, and the program
 *     takes it up later like a message of its own: in the next model call of a turn that runs, or in a turn of its own
 *     once none runs. Its userMessage, the text noticeText() makes, waits for that. One the program takes up and
 *     answers with nothing (the end of a subagent whose report came as a message) ends with a result of no turns,
 *     which begins no turn here: its userMessage comes on its own, and the page puts it in the next turn. So does the
 *     notice of a command the last session left running, which a program going on with the transcript takes up once
 *     the first message has come and before it starts on it: that result, and that of any turn the program runs of its
 *     own before it starts on the message (feed()'s `aside`), leaves the turn begun for the message running.
 *   - an event from outside the conversation (event: a periodic check-in, an outside event, a channel's message) comes
 *     as a replayed user message the program marks as a task notification with a subkind or a source, or of kind
 *     channel; it begins a turn of its own as another conversation's message does.
 * Such a turn begins when the program says it starts (a command_lifecycle, init or status message while no turn runs),
 * not when its first content comes, so that its length is the program's.
 *
 * Each thinking block is a reasoning event, one of a signature and no words (as Amazon Bedrock gives them) too, whose
 * event has no words. One the model wrote as narration, its words to the user between its steps, which the block's
 * signature says (thoughtMarkOf()), is marked `narration`. One with words in a message that holds words of the
 * model's too is marked `besideWords` (besideWordsOf()), as a call there is. How long the model thought, where the program says (thoughtOf()), is its `durationMs`: on the
 * event of a block that came whole, and for a block whose words streamed, on a reasoning event without words after
 * them, which carries the block's marks too. A redacted thinking block is none, as Claude Code's panel shows none. The reply the program makes up for a
 * model call that failed (failedCall(), an API error message) is held back: a turn that ends in an error has its words
 * as the turn's error, so that they show once, and a turn the model goes on in, or that ends otherwise, has it as a
 * reply where it came.
 *
 * While a thinking block the main thread streams shows no thinking text, `thinkingTokens` events give Claude Code's
 * estimate of its tokens so far, as its panel writes it in the working row: 0 as the block starts, then each change,
 * the program's running count (a thinking_tokens system message) once it gives one and before that the estimates its
 * thinking deltas carry added up; null once when the block ends, its text starts, the model starts on its next block
 * or model call, or the turn ends. A replay has none.
 *
 * `notice` is an extra event for a message the program showed the user (a model the organization does not allow, and
 * the model it used instead), which the conversation logs. One that Claude Code's panel shows carries `line`, the line
 * a chat page draws for it (noticeLine()), with `onStart` when the program gave it as it started on a message, and
 * `anytime` when the panel shows it before the conversation shows anything; the conversation passes the line on.
 * `permissionMode` is another, the mode the program says it runs in (its init, and a status message after each switch),
 * which the conversation's mode option follows. `heldMessage` is a third, a message from another session the program
 * holds for the user's review (heldMessageOf()), which comes with the line Claude Code's panel shows for it.
 *
 * What the program tells the user rather than the model comes as `other` events: the output of a command it ran itself
 * (/model, /rename, /cost), which it sends as a reply of its own making, is a line of kind 'localCommand', and a
 * /rename's new title a `title` event too; one the program ran outside a message, such as the switch a set_model request
 * made, comes between turns and begins none. A message a UserPromptSubmit hook blocked, which the program does not keep,
 * is one of kind 'promptBlocked' with the message as it was sent; ExitPlanMode's plan follows its call as one of kind
 * 'plan'. A compaction says what started it and the context's tokens before and after it, and carries the summary
 * the program wrote, which follows its compact_boundary as a message nobody typed and is not shown as a message of its
 * own (compactSummaryOf()). A tool's result says what became of the call (`outcome`, resultOutcome()) when the user
 * declined or stopped it, or accepted a plan or kept the model planning; a WebFetch call's says whether it got the page
 * (`fetched`, fetchedOf()); an Edit's gives the lines it changed, numbered as in the file (`display.patch`,
 * edit-patch.js); a failed call's says when its words are advice to the model or its input did not fit the tool
 * (`forClaude`, `invalidInput`, forClaudeOf()), and why a file tool turned it down (`fileRefusal`, with `inputChanged`
 * when the call ran with input other than its own, failureOf()).
 *
 * The blocks of the editor's own that Claude Code's panel puts before the user's words (the file open in the editor,
 * the lines selected in it) are not the user's: userText() leaves them out, and ideContextOf() gives them as the
 * attachments a page draws.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWork, durableJobs, sessionJobsIn, nextRunOf } = require('./background');
const { imageAttachmentsOf, documentAttachmentsOf, addedFilesOf, pastesRestored } = require('./attachments');
const { patchOf, uncountedWrite } = require('./edit-patch');
const { readLinesOf } = require('./read-lines');
const { searchCountOf } = require('./search-count');
const { webSearchOf } = require('./web-search-hits');
const { createSubagentData, decorate } = require('./subagent-data');
const { callReport, handedReport } = require('./subagent-report');
const { callEnd, agentStopped, rowKind, heldWord, turnedDown, unansweredOf, checkFailureOf, removalRiskOf, ruleToolOf, createCallRuns, ruleDeclined, ROW_BLOCKED } = require('./call-end');
const { resumeFailure } = require('./channel-pin');
const notes = require('./program-notes');

const PROVIDER = 'claude';
const AGENT_TOOLS = new Set(['Task', 'Agent']);
/* The tools that schedule a prompt, and the kinds of pending item (background.js) a scheduled prompt is. */
const SCHEDULERS = new Set(['CronCreate', 'ScheduleWakeup']);
const SCHEDULED_KINDS = new Set(['timer', 'loop', 'wakeUp']);
/* The kinds of task a call running in the foreground can be moved to the background as. */
const MOVABLE = new Set(['local_bash', 'local_agent']);
const INTERRUPTED = '[Request interrupted by user';
/* How a notice the engine sends the conversation begins (a background session's end, a command left running that
   stopped), as the Codex engine's and the chat page's NOTICE_HEAD: the program replays it as a message the user typed,
   and it is given as one nobody typed. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
/* What the text of a reply of the <synthetic> model carries, live and replayed: words the program writes itself with no
   model call, such as "No response requested." for a turn the user stopped, which a program going on from its
   transcript writes as it starts, or an API error message. The conversation host does not take them for the
   conversation going on after a stop (src/agent-host/host.js resumeCut()). */
const PROGRAM_WORDS = Object.freeze({ byProgram: true });
/* The output of a command run in the program itself (/model and the like), which goes to the user and not to the model. */
const LOCAL_OUTPUT = /^\s*<local-command-(?:stdout|stderr|caveat)>/;
/* What a declined call's result begins with, as the program words it whatever the denial said; the reason the user
   gave follows DECLINED_REASON, and a call stopped while it ran carries STOPPED_RUNNING. */
const DECLINED_HEAD = 'The user doesn\'t want to proceed with this tool use.';
const DECLINED_REASON = 'The user provided the following reason for the rejection: ';
/* The other form such a result may give the user's words in, and the note the program may add after them, which is
   not theirs. */
const DECLINED_SAID = 'To tell you how to proceed, the user said:\n';
const DECLINED_NOTE = '\n\nNote: The user\'s next message may contain a correction or preference. Pay close attention \u2014 if they explain what went wrong or how they\'d prefer you to work, consider saving that to memory for future sessions.';
const STOPPED_RUNNING = 'this call was stopped while running';
/* The program's account of a declined or stopped call (tool_use_result, toolUseResult in a transcript). */
const REJECTED = 'User rejected tool use';
/* The program's call_ended (toolCallEnded in a transcript) for a call whose permission request was still waiting when
   the user's stop ended it. */
const STOPPED_BEFORE_RUN = 'stopped_before_run';
/* How ExitPlanMode's result begins once the plan is accepted, and once the user keeps the model planning. */
const PLAN_APPROVED = 'User has approved your plan';
const PLAN_KEPT = 'User chose to stay in plan mode';
/* The result of a call whose request was withdrawn before anyone answered it. */
const ABORTED = 'Aborted';
/* A subagent's call refused, in the program's words. Whether a result is one of the program's sentences for a refusal
   of a permission rule's request that count it declined is call-end.js ruleDeclined(). */
const SUBAGENT_REFUSED = 'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.';
const PLAN_TOOL = 'ExitPlanMode';
/* How many ended subagents keep their titles, for messages of theirs that come after they ended. */
const ENDED_TITLES = 200;
/* How many threads (the main one and subagents) keep the reply they stream. */
const THREADS_KEPT = 200;
/* The wire uuids of the main thread's messages kept for a model_refusal_fallback to name (createMapper() wired). */
const WIRED_KEPT = 4000;
const STOP = Object.freeze({ end_turn: 'endTurn', stop_sequence: 'endTurn', tool_use: 'endTurn', pause_turn: 'endTurn', max_tokens: 'maxTokens', refusal: 'refused' });

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const timeOf = (msg, now) => { const t = msg && Date.parse(msg.timestamp || msg.written_at || ''); return t > 0 ? t : now(); };

/* A tool's result as text; the program's <tool_use_error> wrapper around an error is left out. */
function resultText(content) {
  const text = typeof content === 'string' ? content : !Array.isArray(content) ? ''
    : content.map((p) => (p && p.type === 'text' ? String(p.text || '') : p && p.type === 'image' ? '[image]' : p && p.type === 'document' ? '[document]' : ''))
      .filter(Boolean).join('\n');
  const m = /^\s*<tool_use_error>([\s\S]*)<\/tool_use_error>\s*$/.exec(text);
  return m ? m[1] : text;
}

/* A text block of the editor's own that Claude Code's panel puts before what the user typed: the file open in the
   editor (<ide_opened_file>) or the lines selected in it (<ide_selection>). */
const IDE_BLOCK = /^\s*<(ide_opened_file|ide_selection)>[\s\S]*<\/\1>\s*$/;
const OPENED_BLOCK = /^\s*<ide_opened_file>The user opened (?:the )?file ([\s\S]+?) in (?:the )?(?:IDE|editor)\b[\s\S]*<\/ide_opened_file>\s*$/;
const SELECTED_BLOCK = /^\s*<ide_selection>The user selected (?:the lines (\d+) to (\d+) )?from ([^\n]+?):\n[\s\S]*<\/ide_selection>\s*$/;

/* What the user wrote in a message: its text blocks, without those of the editor's own (IDE_BLOCK). */
function userText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p && p.type === 'text' && !IDE_BLOCK.test(String(p.text || ''))).map((p) => String(p.text || '')).join('\n');
}

/* The words the program's message after a Skill call's result starts with, before the folder of the skill it loaded;
   the record it writes after a slash command you typed that loads a skill starts with them too. */
const SKILL_BASE = 'Base directory for this skill: ';
/* What such a message (`content`) says of the skill it loaded: { file }, its SKILL.md, the folder's own separator
   before the file's name, '' for a folder the message gives as none; null for any other message. */
function skillLoadOf(content) {
  const first = Array.isArray(content) ? content.find((p) => p && p.type === 'text') : null;
  const text = typeof content === 'string' ? content : first ? String(first.text || '') : '';
  if (!text.startsWith(SKILL_BASE)) return null;
  const dir = text.slice(SKILL_BASE.length).split('\n')[0].trim().replace(/[\\/]+$/, '');
  if (!dir || dir === 'none' || dir.startsWith('none ')) return { file: '' };
  return { file: `${dir}${dir.includes('\\') && !dir.includes('/') ? '\\' : '/'}SKILL.md` };
}
/* The SKILL.md of the skill such a message gives the folder of (skillLoadOf), '' for any other message and for one
   with no folder. */
const skillFileOf = (content) => (skillLoadOf(content) || {}).file || '';
/* The slash command a message you sent is, as the program records one and replays it (<command-message>,
   <command-name>, <command-args>): its name without the slash; '' for any other message. */
function commandNameOf(text) {
  const t = String(text || '');
  if (!/^\s*<command-(?:name|message)>/.test(t)) return '';
  const name = /<command-name>\/?([^<]*)<\/command-name>/.exec(t);
  return name ? name[1].trim() : '';
}

/* An <ide_selection> block `text` without its tags, as Claude Code's panel shows the text that was sent for a
   selection. */
const selectionSaid = (text) => String(text || '').replace(/^\s*<ide_selection>/, '').replace(/<\/ide_selection>\s*$/, '').trim();

/*
 * The editor's own blocks of a message (IDE_BLOCK) as the attachments a page draws for them: { kind 'file', name, path,
 * opened: true } for the file open in the editor, { kind 'selection', name, path, startLine, endLine, opened: true,
 * text } for selected lines (no lines when the block names none), `text` the words the block sent (selectionSaid). []
 * for a message without such a block.
 */
function ideContextOf(content) {
  const out = [];
  for (const p of Array.isArray(content) ? content : []) {
    const t = p && p.type === 'text' ? String(p.text || '') : '';
    const o = OPENED_BLOCK.exec(t);
    const s = o ? null : SELECTED_BLOCK.exec(t);
    const file = o ? o[1].trim() : s ? s[3].trim() : '';
    if (!file) continue;
    const name = file.split(/[\\/]/).pop() || file;
    if (o) out.push({ kind: 'file', name, path: file, opened: true });
    else out.push({ kind: 'selection', name, path: file, ...(s[1] ? { startLine: Number(s[1]), endLine: Number(s[2]) } : {}), opened: true, text: selectionSaid(t) });
  }
  return out;
}

/* How WebFetch's result begins when it brought nothing back from the address, as Claude Code's panel tells it. */
const NOT_FETCHED = /^(REDIRECT DETECTED|The server returned HTTP |Not fetched: |Artifact [\da-f-]{36}: |https?:\/\/\S+ (was not fetched|is a (shared )?claude\.ai ))/;

/*
 * Whether a WebFetch call that did not fail got the page, as Claude Code's panel says Fetched or Not fetched: by the HTTP
 * status in the program's account of the call (`meta`, tool_use_result), unless a 2xx answer may have been rewritten
 * (mayBeRewritten, or a plugin's rewrite in `resultMeta`, tool_result_meta); else by how the result `text` begins. null
 * for an empty result, of which the panel says nothing.
 */
function fetchedOf(text, meta, resultMeta) {
  const t = String(text || '');
  if (!t) return null;
  const m = meta && typeof meta === 'object' ? meta : {};
  const ok = typeof m.code === 'number' && m.code >= 200 && m.code < 300;
  const rewritten = ok && (m.mayBeRewritten === true || [resultMeta].flat().some((x) => !!x && typeof x === 'object' && !!x.rewritten_by_plugin));
  if (typeof m.code === 'number' && !rewritten) return ok;
  return !NOT_FETCHED.test(t);
}

/*
 * What became of tool call `tool` by its result `text`, for a page to say in a word what the result tells the model at
 * length: { outcome: 'declined' } when the user said no, with `reason` when the user said what to do instead;
 * { outcome: 'interrupted' } for a call stopped while it ran (the program's correction in the words of a refusal); for
 * ExitPlanMode, { outcome: 'approved' } once the plan is accepted and { outcome: 'kept' } (with `reason`) when the model
 * is told to go on planning. null for any other result. `meta` is the program's own account of the call
 * (tool_use_result), which for the first two is REJECTED; `entry` is the program's entry for the result in
 * tool_result_meta (resultMetaOf(), transcriptResultMeta()). Where it is known whether a refused call ran, ranOutcome()
 * gives the outcome instead (Stopped or Interrupted).
 * A declined call whose entry does not say why it did not run (no kind: a transcript an older program wrote, or a
 * transcript record that holds several results) is also `unrecorded`: Claude Code's panel then reads the result as an
 * error it has no word for, and does not say Declined at the row's end. Any other call except a question or a plan is
 * `unrecorded` too when its result, with no kind, is in UNRECORDED_ENDS: the panel writes nothing at its row's end and
 * nothing in its box, and a change's row says Stopped or Not applied (media/claude-end-words.js declinedWord). A call
 * stopped while it ran is only interrupted where it has a kind.
 * By the reason a call other than ExitPlanMode did not run (call-end.js rowKind()), as the panel says Stopped,
 * Declined or Blocked whatever the text of its result:
 *   { outcome: 'interrupted' }   interrupted, cancelled or left unanswered; also a refusal of a permission rule's
 *                                request that the user withdrew (result Aborted)
 *   { outcome: 'declined' }      such a refusal the user answered no to (permission_decision source user_reject, no
 *                                reason_type), or whose result is one of the program's sentences for a refusal
 *                                (ruleDeclined())
 *   null                         one the settings or auto mode turned down, its row saying Blocked (call-end.js
 *                                heldWord())
 */
function resultOutcome(text, { isError = false, meta = null, tool = '', entry = null } = {}) {
  const t = String(text || '');
  if (tool === PLAN_TOOL && !isError && t.startsWith(PLAN_APPROVED)) return { outcome: 'approved' };
  if (tool === PLAN_TOOL && t.startsWith(PLAN_KEPT)) return { outcome: 'kept' };
  if (!isError) return null;
  const e = entry && typeof entry === 'object' ? entry : {};
  const kind = tool === PLAN_TOOL ? '' : rowKind(e);
  if (kind === 'interrupted' || kind === 'unanswered') return { outcome: 'interrupted' };
  if (kind === 'permission-rule') {
    const d = e.permission_decision && typeof e.permission_decision === 'object' ? e.permission_decision : {};
    const byUser = d.source === 'user_reject' && !d.reason_type;
    if (t === ABORTED || (byUser && t.startsWith(ABORTED))) return { outcome: 'interrupted' };
    if (!byUser && !ruleDeclined(t)) return null;
    return { outcome: 'declined', ...declinedReason(t) };
  }
  if (ROW_BLOCKED.has(kind)) return null;
  const bare = t.endsWith(DECLINED_NOTE) ? t.slice(0, -DECLINED_NOTE.length) : t;
  if (!kind && tool !== PLAN_TOOL && tool !== ASK_TOOL && UNRECORDED_ENDS.has(bare)) return { outcome: 'declined', unrecorded: true };
  if (!(meta === REJECTED || t.startsWith(DECLINED_HEAD))) return null;
  if (kind && t.includes(STOPPED_RUNNING)) return { outcome: 'interrupted' };
  const said = declinedReason(t);
  if (tool === PLAN_TOOL) return { outcome: 'kept', ...said };
  return { outcome: 'declined', ...said, ...(kind ? {} : { unrecorded: true }) };
}
const ASK_TOOL = 'AskUserQuestion';
/* The program's sentences for a call that was cut short, other than its refusals (DECLINED_HEAD): its line for a
   call the user stopped, its lines for a subagent's call and for an action the user turned down, and
   the call of a task that was stopped before it ran or while it ran. */
const UNRECORDED_ENDS = new Set(['[Request interrupted by user for tool use]', SUBAGENT_REFUSED,
  'The user doesn\'t want to take this action right now. STOP what you are doing and wait for the user to tell you how to proceed.',
  '[Tool call not completed: your task was stopped. The call may have run in part or in full. Run it again only if a later message tells you to continue.]',
  '[Tool call skipped: your task was stopped before this call ran. Run it only if a later message tells you to continue.]']);

/* The tools whose rows have their own wording for how a call ended: a question and a plan. */
const OWN_WORDS = new Set([ASK_TOOL, PLAN_TOOL]);

/*
 * The outcome of a call the conversation itself made (`id`, of tool `tool`), from what `runs` (call-end.js
 * createCallRuns()) knows of whether it and the calls of its reply ran, which the panel shows instead of the outcome
 * its kind and words give (resultOutcome()): { outcome: 'interrupted' } for one cancelled with another (Stopped), {
 * outcome: 'interrupted', cut: true } for one that may have run (Interrupted); null when neither applies, and always
 * for a question or a plan. While the conversation runs (`live`), a cut call the program says was stopped while its
 * request still waited (call_ended stopped_before_run in `entry`) carries `beforeRun` too: the transcript then says it
 * never ran, so a page that draws the conversation again says Declined (chat/src/host/claude-drawn-again.js).
 */
function ranOutcome(runs, id, tool, entry, { live = false } = {}) {
  if (OWN_WORDS.has(tool) || !runs.tracked(id)) return null;
  const end = runs.endOf(id);
  if (end === 'cancelled') return { outcome: 'interrupted' };
  if (end !== 'cut') return null;
  const ended = entry && typeof entry === 'object' && typeof entry.call_ended === 'string' ? entry.call_ended : '';
  return { outcome: 'interrupted', cut: true, ...(live && ended === STOPPED_BEFORE_RUN ? { beforeRun: true } : {}) };
}

/* The words the user gave with a refusal whose result is `t`, as { reason }, in either form a result gives them in and
   without the note the program adds after them; {} for none. */
function declinedReason(t) {
  const i = t.indexOf(DECLINED_REASON);
  const j = i >= 0 ? -1 : t.indexOf(DECLINED_SAID);
  const said = i >= 0 ? t.slice(i + DECLINED_REASON.length) : j >= 0 ? t.slice(j + DECLINED_SAID.length) : '';
  const reason = (said.endsWith(DECLINED_NOTE) ? said.slice(0, -DECLINED_NOTE.length) : said).trim();
  return reason ? { reason } : {};
}

/* The shell tools, whose advice to the model is a failure of their own unless the call's input was invalid. */
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

/* The entry of the program's tool_result_meta (a list on the message that holds the results) for result `id`, or null. */
function resultMetaOf(list, id) {
  const found = [list].flat().find((x) => !!x && typeof x === 'object' && x.id === id);
  return found || null;
}

/*
 * The same entry made from a transcript record `r` that holds one tool result, as the program's own history reader
 * makes it from the record's fields below, reading before_run from the transcript as Claude Code's panel does. null
 * when the record has none of these fields.
 */
function transcriptResultMeta(r) {
  const rec = r && typeof r === 'object' ? r : {};
  const rewritten = !!rec.toolResultRewritten;
  const remedy = !rewritten && rec.toolResultRemedy && typeof rec.toolResultRemedy === 'object' ? rec.toolResultRemedy : null;
  const refusal = !rewritten && rec.toolResultFileRefusal && typeof rec.toolResultFileRefusal === 'object' ? rec.toolResultFileRefusal : null;
  const decided = rec.permissionDecision && typeof rec.permissionDecision === 'object' && rec.permissionDecision.decision === 'reject' ? rec.permissionDecision : null;
  const forModel = rewritten ? null : forClaudeTextsOf(rec.toolResultForClaude);
  const entry = {
    ...(typeof rec.toolDenialKind === 'string' && rec.toolDenialKind ? { non_execution_kind: rec.toolDenialKind } : {}),
    ...(decided ? { permission_decision: { decision: 'reject', ...(typeof decided.source === 'string' ? { source: decided.source } : {}),
      ...(typeof decided.reasonType === 'string' ? { reason_type: decided.reasonType } : {}) } } : {}),
    ...(forModel ? { for_claude: forModel } : {}),
    ...(rec.toolDenialBeforeRun === true && typeof rec.toolDenialKind === 'string' && rec.toolDenialKind ? { before_run: true } : {}),
    ...(typeof rec.toolCallEnded === 'string' && rec.toolCallEnded ? { call_ended: rec.toolCallEnded } : {}),
    ...(remedy ? { remedy } : {}),
    ...(refusal ? { file_refusal: refusal } : {}),
    ...(rec.toolInputInvalid === true && !rewritten ? { input_invalid: true } : {}),
    ...(rewritten ? { rewritten_by_plugin: true } : {}),
    ...(inputChangedOf(rec.executedInput) ? { input_changed: true } : {}),
    ...(refusedByOf(rec) ? { refused_by: refusedByOf(rec) } : {}),
  };
  return Object.keys(entry).length ? unansweredEntry(entry, rec) : null;
}

/* The parts of a result written for the model alone as a transcript keeps them (toolResultForClaude), as the panel
   takes them: 1 to FOR_CLAUDE_MOST non-empty texts of at most FOR_CLAUDE_CHARS characters each; null for anything
   else. */
const FOR_CLAUDE_MOST = 16;
const FOR_CLAUDE_CHARS = 2000;
function forClaudeTextsOf(v) {
  return Array.isArray(v) && v.length > 0 && v.length <= FOR_CLAUDE_MOST && v.every((p) => typeof p === 'string' && p !== '' && p.length <= FOR_CLAUDE_CHARS) ? v.slice() : null;
}

/* The sources executedInput can name in a transcript that change the input a call runs with: a mod, a hook of the
   settings, or the user's answer to the call's permission request. */
const INPUT_CHANGERS = new Set(['mod', 'settings-hook', 'permission-answer']);

/* Whether a transcript record's executedInput `x` says the call ran with input other than its own, as Claude Code's
   panel reads it: its sources are a non-empty list, and every entry is one of INPUT_CHANGERS. The program writes only
   that list in executedInput.sources; anything else says no change. */
function inputChangedOf(x) {
  const sources = x !== undefined && x !== null ? Object(x).sources : undefined;
  return Array.isArray(sources) && sources.length > 0 && sources.every((s) => INPUT_CHANGERS.has(s));
}

/* What refused a call without asking the user, as the program says it live (tool_result_meta refused_by): a hook, a
   rule of the settings, Don't ask mode or auto mode. */
const REFUSERS = new Set(['rule', 'hook', 'auto_mode', 'dont_ask']);
/* The kinds of a call auto mode turned down, as a transcript keeps them (toolDenialKind). */
const AUTO_KINDS = new Set(['automode-blocked', 'automode-unavailable', 'automode-parsing-error']);

/*
 * refused_by for transcript record `r`, as Claude Code's panel works it out from the record once it reads the
 * conversation from its transcript, the program writing it there only as the decision it made (permissionDecision):
 * auto_mode for a call auto mode turned down; for a rejection, hook for one a hook gave, dont_ask for one Don't ask mode
 * gave, rule for one a rule of the settings gave. '' for any other, and for one the editor gave (toolDenialFromHost).
 */
function refusedByOf(r) {
  const rec = r && typeof r === 'object' ? r : {};
  const d = rec.permissionDecision && typeof rec.permissionDecision === 'object' ? rec.permissionDecision : {};
  if (rec.toolDenialFromHost) return '';
  if (AUTO_KINDS.has(rec.toolDenialKind)) return 'auto_mode';
  if (d.decision !== 'reject') return '';
  if (d.reasonType === 'hook' || d.source === 'hook') return 'hook';
  if (rec.toolDenialAfterRun) return '';
  if (d.reasonType === 'mode' && d.reasonCode === 'mode:dontAsk') return 'dont_ask';
  return (d.reasonType === 'rule' || (d.reasonType === 'subcommandResults' && typeof d.ruleSource === 'string')) && !d.notByDenyRule ? 'rule' : '';
}

/*
 * What a failed call's result is to the person, by the program's entry for it in tool_result_meta (`entry`), for a page
 * to fold the words under a line as Claude Code's panel does: { forClaude: true } when the error is advice to the model
 * on what to do next (remedy kind advice_to_claude) and asks nothing of the person, which for a shell tool holds only
 * when its input was invalid; { invalidInput: true } when the call's input did not fit the tool. Neither where a plugin
 * rewrote the result or the call ran with input other than its own. null for anything else, and for a result that did
 * not fail.
 */
function forClaudeOf(entry, { tool = '', isError = false } = {}) {
  const e = entry && typeof entry === 'object' ? entry : null;
  if (!isError || !e || !tool || e.rewritten_by_plugin || e.input_changed) return null;
  const invalid = e.input_invalid === true;
  const advice = !!e.remedy && typeof e.remedy === 'object' && e.remedy.kind === 'advice_to_claude' && (invalid || !SHELL_TOOLS.has(tool));
  if (!advice && !invalid) return null;
  return { ...(advice ? { forClaude: true } : {}), ...(invalid ? { invalidInput: true } : {}) };
}

/*
 * The words, other than the user's answer, that Claude Code's panel writes at the end of a row for a call the
 * conversation itself made. They come from the program's entry for the call's result (`entry`) and its account of the
 * call (`account`, tool_use_result, null where that may have been rewritten). A page writes them
 * (media/claude-end-words.js, claude-refusal-words.js) from these fields:
 *   endWord       Not run, Blocked, Withheld or Stopped for an error the user's answer did not end (`decided` false:
 *                 call-end.js heldWord())
 *   turnedDown    the settings or auto mode turned the call down, so the row may show a sentence naming which
 *                 (call-end.js turnedDown())
 *   longSleep     a shell call refused as a long wait (remedy long_sleep)
 *   checkFailure  why auto mode could not check a call that did not run (call-end.js checkFailureOf())
 *   removalRisk   the risk the safety check named when it refused a delete (call-end.js removalRiskOf())
 *   ruleTool      for a call auto mode refused, the tool of the permission rule that would let it run
 *                 (call-end.js ruleToolOf())
 *   rewritten     a plugin rewrote the failed call's result (rewritten_by_plugin)
 *   runFailure    the program's word for a Bash call that ended without an error but failed (hiddenRunFailure: 'tests'
 *                 for tests that failed)
 *   exitWords, exitMeaning  what the program makes of the exit code of a Bash call that is not an error
 *                 (returnCodeInterpretation, with its exitMeaning), not for one moved to the
 *                 background with nothing printed
 * {} for none of these.
 */
function rowEndOf({ tool = '', text = '', isError = false, entry = null, account = null, decided = false } = {}) {
  const out = {};
  const e = entry && typeof entry === 'object' ? entry : {};
  const remedy = e.remedy && typeof e.remedy === 'object' ? e.remedy : {};
  if (isError) {
    const kind = rowKind(e);
    const word = decided ? '' : heldWord({ tool, text, isError, entry: e, kind });
    if (word) out.endWord = word;
    if (!decided && turnedDown({ tool, text, kind })) out.turnedDown = true;
    if (SHELL_TOOLS.has(tool) && remedy.long_sleep === true) out.longSleep = true;
    if (word === 'Not run' && checkFailureOf(e)) out.checkFailure = checkFailureOf(e);
    if (removalRiskOf(e)) out.removalRisk = removalRiskOf(e);
    if (ruleToolOf(e)) out.ruleTool = ruleToolOf(e);
    if (e.rewritten_by_plugin === true) out.rewritten = true;
    return out;
  }
  const a = tool === 'Bash' && account && typeof account === 'object' && account.mayBeRewritten !== true ? account : null;
  if (!a) return out;
  const said = (v) => (typeof v === 'string' && v.length > 0 && v.length <= ACCOUNT_WORDS_MOST ? v : '');
  if (said(a.hiddenRunFailure)) out.runFailure = said(a.hiddenRunFailure);
  const quiet = typeof a.backgroundTaskId === 'string' && !!a.backgroundTaskId && a.stdout === '' && a.stderr === '';
  if (!quiet && said(a.returnCodeInterpretation)) {
    out.exitWords = said(a.returnCodeInterpretation);
    if (said(a.exitMeaning)) out.exitMeaning = said(a.exitMeaning);
  }
  return out;
}
/* rowEndOf() takes a string of the program's account of a call only up to this many characters; a longer one counts
   as none. */
const ACCOUNT_WORDS_MOST = 500;

/* The program's entry for a result (`entry`) as the panel reads it when message or transcript record `m` says no one
   answered the request for its calls (call-end.js unansweredOf()): with its kind replaced by 'unanswered' when it has
   one. */
function unansweredEntry(entry, m) {
  const e = entry && typeof entry === 'object' ? entry : null;
  const kind = e && (e.non_execution_kind || e.stop_kind === 'user-rejected');
  return kind && unansweredOf(m) ? { ...e, non_execution_kind: 'unanswered' } : e;
}

/* The parts of a failed shell call's result that the program marks as written for the model alone (for_claude in its
   entry of tool_result_meta, `entry`), which Claude Code's panel leaves out of the call's output; null for none, and
   for any other call. */
function forClaudePartsOf(entry, { tool = '', isError = false } = {}) {
  const list = isError && SHELL_TOOLS.has(tool) && entry && typeof entry === 'object' && Array.isArray(entry.for_claude) ? entry.for_claude : [];
  const parts = list.filter((p) => typeof p === 'string' && p !== '');
  return parts.length ? parts : null;
}

/* Whether a call's result came as blocks of text rather than one text, for the calls whose row Claude Code's panel
   draws by that (an EnterWorktree's: media/claude-tool-names.js worktreeRow): { resultInBlocks: true } then, null
   otherwise. */
const BLOCKS_READ = new Set(['EnterWorktree']);
function inBlocksOf(tool, content) {
  return BLOCKS_READ.has(tool) && Array.isArray(content) ? { resultInBlocks: true } : null;
}

/* The reasons the program gives for a file tool turning a call down (file_refusal in tool_result_meta). */
const FILE_REFUSALS = new Set(['changed_since_read', 'not_read', 'text_not_found', 'text_repeated', 'no_change', 'file_not_found',
  'folder_not_found', 'path_not_found', 'too_large', 'part_too_large', 'is_folder', 'not_text']);

/*
 * Why a file tool turned the call down, by the program's entry for it in tool_result_meta (`entry`), for a page to say
 * in a sentence as Claude Code's panel does: { reason }, with `matches` for a text found more than once, `bytes` for a
 * file too large and `suggestion` where the program names a path it may have meant. null for a reason not known, or one
 * without the figure it needs.
 */
function fileRefusalOf(entry) {
  const f = entry && typeof entry === 'object' && entry.file_refusal && typeof entry.file_refusal === 'object' ? entry.file_refusal : null;
  const reason = f && typeof f.reason === 'string' && FILE_REFUSALS.has(f.reason) ? f.reason : '';
  if (!reason) return null;
  if (reason === 'text_repeated') return Number.isSafeInteger(f.matches) && f.matches > 1 ? { reason, matches: f.matches } : null;
  if (reason === 'too_large') return Number.isSafeInteger(f.bytes) && f.bytes >= 0 ? { reason, bytes: f.bytes } : null;
  if (/_not_found$/.test(reason) && typeof f.suggestion === 'string') return { reason, suggestion: f.suggestion };
  return { reason };
}

/* What a failed call's row says of why it failed, by the program's entry for it (`entry`): the file tool's refusal
   (fileRefusalOf) as `fileRefusal`, `inputChanged` when the call ran with input other than its own, and what refused
   the call without asking (REFUSERS) as `refusedBy`, unless a plugin rewrote its result. null for a result that did
   not fail, or an entry that says none of these. */
function failureOf(entry, isError) {
  if (!isError || !entry || typeof entry !== 'object') return null;
  const refusal = fileRefusalOf(entry);
  const by = REFUSERS.has(entry.refused_by) && !entry.rewritten_by_plugin ? entry.refused_by : '';
  const out = { ...(refusal ? { fileRefusal: refusal } : {}), ...(entry.input_changed === true ? { inputChanged: true } : {}), ...(by ? { refusedBy: by } : {}) };
  return Object.keys(out).length ? out : null;
}

/*
 * The plan an ExitPlanMode call `id` puts to the user, as an `other` event of kind 'plan' that a page draws as the plan's
 * card: `text` the plan in Markdown, `detail.file` the file the program keeps it in. null for a call with no plan.
 */
function planOf(id, input, at) {
  const plan = input && typeof input.plan === 'string' ? input.plan : '';
  if (!plan.trim()) return null;
  const ev = { type: 'other', kind: 'plan', id: `plan:${id}`, title: 'Claude’s plan', text: plan, status: 'done', at };
  if (typeof input.planFilePath === 'string' && input.planFilePath) ev.detail = { file: input.planFilePath };
  return ev;
}

/* A local command's output without the program's tags around it. */
const localText = (raw) => String(raw || '').replace(/<\/?local-command-(?:stdout|stderr)>/g, '').trim();

/*
 * The output of a command the program ran itself (/model, /rename and the like) as a line for the user: an `other`
 * event of kind 'localCommand', `title` its first line without Markdown code marks, `text` the whole of it, `detail`
 * the command and its arguments when the program names them, with the answer's form (`form`, one of NOTE_FORMS, by
 * which Claude Code's panel draws it as a note), its outcome when the program gives one (`outcome`, its kind, such as
 * 'unavailable_headless'), and `plugin` true for a command a plugin started; status 'failed' for what it wrote to
 * stderr. `typed` marks the output a transcript keeps in a record of its own after a command typed in a message
 * (`commandResult`), which Claude Code's panel draws under the command. null for none.
 */
const NOTE_FORMS = new Set(['note', 'note_and_more', 'columns']);
function localCommandOf(raw, { command = '', args = '', form = '', outcome = null, plugin = '', id = '', at, typed = false } = {}) {
  const text = localText(raw);
  if (!text) return null;
  const title = (text.split('\n').map((l) => l.trim()).find(Boolean) || '').replace(/`([^`]*)`/g, '$1');
  const ev = { type: 'other', kind: 'localCommand', title, text, status: /<local-command-stderr>/.test(String(raw)) ? 'failed' : 'done', at };
  if (id) ev.id = `local:${id}`;
  if (typed === true) ev.commandResult = true;
  const came = outcome && typeof outcome === 'object' && typeof outcome.kind === 'string' && outcome.kind ? outcome.kind.slice(0, 40) : '';
  if (command || came) {
    ev.detail = { command: String(command || ''), args: String(args || ''), ...(NOTE_FORMS.has(form) ? { form } : {}),
      ...(came ? { outcome: came } : {}), ...(typeof plugin === 'string' && plugin ? { plugin: true } : {}) };
  }
  return ev;
}

/* The title a /rename gave the conversation, by its output; '' for any other output. */
const renamedTo = (text) => { const m = /^Session renamed to:\s*(.+)$/m.exec(String(text || '')); return m ? m[1].trim() : ''; };

/*
 * A message a UserPromptSubmit hook stopped before the model saw it, which the program does not keep: an `other` event of
 * kind 'promptBlocked', `title` the hook's reason, `text` what the program told the user, and `detail` { reason, prompt },
 * the message as it was sent, for a page to give back to the user. `ending` is the program's prompt_submit_outcome
 * (promptSubmitEnding in a transcript); null when it says the message went on or was kept.
 */
function promptBlockedOf(content, ending, { id = '', at } = {}) {
  const e = ending && typeof ending === 'object' ? ending : null;
  const kind = e ? String((e.ending && e.ending.kind) || e.kind || '') : '';
  const kept = e ? (e.prompt_kept !== undefined ? e.prompt_kept : e.promptKept) : true;
  if (kept !== false || (kind !== 'blocked_by_hook' && kind !== 'no_verdict')) return null;
  const reason = String((e.ending && e.ending.reason) || e.reason || '').trim();
  const text = String(content || '');
  const cut = text.lastIndexOf('Original prompt: ');
  const prompt = cut >= 0 ? text.slice(cut + 'Original prompt: '.length) : '';
  const ev = { type: 'other', kind: 'promptBlocked', title: reason ? `A UserPromptSubmit hook blocked this message: ${reason}` : 'A UserPromptSubmit hook blocked this message.',
    text, detail: { reason, prompt }, status: 'failed', at };
  if (id) ev.id = `blocked:${id}`;
  return ev;
}

/* A held message's sender as Claude Code's panel names it: who the program says sent it, and the name the sender gave
   itself. */
function heldSender(m) {
  const name = String(m.from_name || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/^@+/, '').trim().slice(0, 64);
  const from = String(m.from || '').trim() || 'an unidentified session';
  return name ? `${from} (calls itself @${name})` : from;
}
/* What Claude Code's panel says of why the program holds a message, by its cause; how to deliver without review. */
const HOW_TO_ACCEPT = 'set "crossSessionInbound" to "accept" in Claude Code\'s user settings file (all your sessions on this computer)';
const MAY_EXPIRE = `It will be dropped if it waits too long (5 minutes by default).\nTo deliver messages without review, ${HOW_TO_ACCEPT}. Claude may then act on messages before you have read them.\nTo make later messages wait longer instead, set "dialogExpiry" to "10m" or "never" in that file.`;
const HOLD_CAUSES = Object.freeze({
  'mode-mismatch': `This session or the sender bypasses permission prompts and the other does not, so Claude hasn't seen it. ${MAY_EXPIRE}`,
  'no-mode-asserted': `This session bypasses permission prompts and the sender did not state its permission mode, so Claude hasn't seen it. ${MAY_EXPIRE}`,
  'explicit-setting': `Your "crossSessionInbound" setting is "hold", so Claude hasn't seen it.\nTo deliver messages without review, ${HOW_TO_ACCEPT}. Claude may then act on messages before you have read them.`,
  'repo-setting': `This project sets "crossSessionInbound" to "hold" in .claude/settings.json or .claude/settings.local.json, so Claude hasn't seen it. A project can be stricter than your own setting.\nTo deliver messages without review, remove that setting there and ${HOW_TO_ACCEPT}. Claude may then act on messages before you have read them.`,
  'managed-setting': 'Your organization set "crossSessionInbound" to "hold", so Claude hasn\'t seen it. Ask your admin to change that setting.',
  'invalid-setting': 'Your user settings, this project\'s settings, or --settings has an unrecognized "crossSessionInbound" value, so Claude hasn\'t seen it.\nSet that value to "accept", "hold", or "refuse".',
});
const HOLD_OTHER = 'Claude hasn\'t seen it. The "crossSessionInbound" setting controls which messages are held.';
const DROP_OUTCOMES = Object.freeze({
  expired: ': it waited too long, or too many messages were held. Ask the sender to send it again', refused: ': this session no longer accepts messages from other sessions',
  denied: ': you denied it', discarded: ': the session ended', dropped: ': the limits on messages from other sessions stopped it',
});

/*
 * A peer_message_hold message of the program's (a message from another session it holds for the user's review, then
 * released or dropped) as a `heldMessage` event:
 *   holdId        the handle the answer takes (decide_held_peer_message), the same on each message of one hold
 *   state         'held', 'released' or 'dropped'
 *   sender        who sent it, as Claude Code's panel says it (heldSender()); `verifiedPid` the sender's process the
 *                 system vouches for
 *   cause         why it is held: mode-mismatch, no-mode-asserted, explicit-setting, repo-setting, managed-setting,
 *                 invalid-setting, mode-unknown, or none while it only waits for its turn
 *   canDeliver    whether the user can deliver it now: true only while it is held for a host that shows held messages
 *                 (set_peer_delivery shows_held_messages), with `preview` { text, isWhole, totalChars }, the sender's
 *                 words as they are to be shown to the user and given to no model, and `alwaysScope` and
 *                 `sessionClass`, what an "always deliver" answer would cover
 *   outcome       for a dropped one, what dropped it
 * null for a message that is not one.
 */
function heldMessageOf(m, at) {
  if (!m || m.type !== 'system' || m.subtype !== 'peer_message_hold') return null;
  const state = m.state === 'held' || m.state === 'released' || m.state === 'dropped' ? m.state : '';
  if (!state) return null;
  const ev = { type: 'heldMessage', state, sender: heldSender(m), at };
  if (typeof m.hold_id === 'string' && m.hold_id) ev.holdId = m.hold_id;
  if (typeof m.message_uuid === 'string' && m.message_uuid) ev.messageId = m.message_uuid;
  if (typeof m.cause === 'string' && m.cause) ev.cause = m.cause;
  if (Number.isInteger(m.verified_pid)) ev.verifiedPid = m.verified_pid;
  if (state === 'dropped' && typeof m.outcome === 'string') ev.outcome = m.outcome;
  const p = m.preview && typeof m.preview === 'object' ? m.preview : null;
  ev.canDeliver = state === 'held' && m.can_deliver === true && !!ev.holdId && !!p && typeof p.text === 'string';
  if (ev.canDeliver) {
    ev.preview = { text: p.text, isWhole: p.is_whole === true, totalChars: Number.isFinite(p.total_chars) ? p.total_chars : p.text.length };
    if (typeof m.always_scope === 'string') ev.alwaysScope = m.always_scope;
    if (typeof m.session_class === 'string') ev.sessionClass = m.session_class;
  }
  return ev;
}

/*
 * The grey line Claude Code's panel shows for held message `ev` (heldMessageOf()), as an `other` event of kind
 * 'localCommand': held for review, or why it is held; released to Claude; dropped and why. `shown` keeps the messages
 * told as held, so that a second notice of one says it is still held and its release is told once. null for one the
 * panel says nothing of (a hold whose cause it does not know, a release of one it never told).
 */
function heldLineOf(ev, shown, at) {
  if (!ev) return null;
  const key = ev.messageId || '';
  let text = '';
  if (ev.state === 'held') {
    if (ev.cause === 'mode-unknown') return null;
    const head = key && shown.has(key) ? `Still holding the message from ${ev.sender}` : `Held a message from ${ev.sender}`;
    if (key) { shown.add(key); if (shown.size > 100) shown.delete(shown.values().next().value); }
    text = ev.canDeliver ? `${head} for your review.` : !ev.cause && ev.holdId ? `${head}. It will be delivered when Claude has worked through the messages ahead of it.`
      : `${head}. ${HOLD_CAUSES[ev.cause] || HOLD_OTHER}`;
  } else if (ev.state === 'released') {
    if (key && !shown.delete(key)) return null;
    text = `Released the held message from ${ev.sender} to Claude.`;
  } else {
    if (key) shown.delete(key);
    text = `Dropped the held message from ${ev.sender} without delivering it${DROP_OUTCOMES[ev.outcome] || ''}.`;
  }
  const out = { type: 'other', kind: 'localCommand', title: text.split('\n')[0], text, status: 'done', at };
  if (ev.holdId || key) out.id = `held:${ev.holdId || key}:${ev.state}:${at}`;
  return out;
}

/* The tags of the informational messages Claude Code's panel shows whatever their level, also before the conversation
   shows anything. */
const SHOWN_TAGS = new Set(['brass_thimble', 'managed_mcp_arrived']);

/*
 * The line for an informational message of the program's (as it comes, or as a transcript keeps it) that Claude Code's
 * panel shows in the conversation: an `other` event of kind 'localCommand', the grey line a command the program ran
 * itself gives, with `title` its first line, `text` all of it, and `level` the program's level ('warning', 'error').
 * Its `id` is made of the time the program gives it and its words, which the message and the transcript's record of it
 * share, their uuids being different. null for one the panel leaves out: of level 'info' and no tag of SHOWN_TAGS,
 * with no words, a message a hook blocked (promptBlockedOf()), or one that says prompt caching is off, which the panel
 * shows in a warning over the message box instead (program-notes.js cachingOffOf(), extras.js).
 */
function noticeLine(msg, { at } = {}) {
  const m = msg && typeof msg === 'object' ? msg : null;
  if (!m || m.type !== 'system' || m.subtype !== 'informational' || typeof m.content !== 'string') return null;
  const text = m.content.trim();
  if (!text || (m.level === 'info' && !SHOWN_TAGS.has(m.tag)) || notes.CACHING_OFF_TAGS.includes(m.tag)) return null;
  if (promptBlockedOf(m.content, m.prompt_submit_outcome || m.promptSubmitEnding)) return null;
  const title = text.split('\n').map((l) => l.trim()).find(Boolean);
  const ev = { type: 'other', kind: 'localCommand', title, text, status: 'done', at };
  if (typeof m.level === 'string' && m.level) ev.level = m.level;
  if (typeof m.timestamp === 'string' && m.timestamp) ev.id = `informational:${m.timestamp}:${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}`;
  else if (typeof m.uuid === 'string' && m.uuid) ev.id = `informational:${m.uuid}`;
  return ev;
}

/* When the organization's settings refused the model that informational message `msg` says they refused
   (model_restriction, modelRestriction in a transcript): 'start' as the program started on a message, 'switch' as it
   was switched to that model; '' for a message of another kind. */
const restrictionAt = (msg) => {
  const r = msg && typeof msg === 'object' ? msg.model_restriction || msg.modelRestriction : null;
  return r && typeof r === 'object' && (r.at === 'start' || r.at === 'switch') ? r.at : '';
};

/* What a compaction's metadata says of it (compact_metadata, compactMetadata in a transcript): `trigger` 'manual' or
   'auto', and the context's tokens before and after it. */
function compactionFields(meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const out = {};
  if (m.trigger === 'manual' || m.trigger === 'auto') out.trigger = m.trigger;
  const pre = num(m.pre_tokens !== undefined ? m.pre_tokens : m.preTokens);
  const post = num(m.post_tokens !== undefined ? m.post_tokens : m.postTokens);
  if (pre > 0) out.preTokens = pre;
  if (post > 0) out.postTokens = post;
  return out;
}

/*
 * The summary a compaction carries the conversation on with, from the message the program sends after its
 * compact_boundary: a user message nobody typed (isSynthetic, or isCompactSummary as a transcript marks it) whose
 * content is text only, as Claude Code's panel takes it. null for any other message.
 */
function compactSummaryOf(msg) {
  if (!msg || msg.type !== 'user' || msg.parent_tool_use_id || msg.isReplay === true) return null;
  if (msg.isSynthetic !== true && msg.isCompactSummary !== true) return null;
  const c = msg.message ? msg.message.content : undefined;
  if (Array.isArray(c) ? !c.length || c.some((b) => !b || b.type !== 'text') : typeof c !== 'string') return null;
  return userText(c);
}

/*
 * What a user record that nobody typed is, by what the program wrote on it: 'task-notification' (a background task
 * ended), 'subagent-message' (a subagent of this conversation told it something while it runs: a peer message from a
 * task that is not a hand-back), 'subagent-report' (a subagent handed back its report, a peer message from a task of
 * this conversation), 'peer' (another conversation's message, sent with SendMessage), 'scheduled' (a scheduled prompt
 * fired), 'event' (an event from outside the conversation: a periodic check-in, an outside event, a channel's
 * message, which the program marks as a task notification with a subkind or a source, or as of kind channel); '' for
 * any other record.
 */
function syntheticOrigin(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const o = rec.origin && typeof rec.origin === 'object' ? rec.origin : {};
  if (o.kind === 'channel' || (o.kind === 'task-notification' && (o.subkind !== undefined || o.source !== undefined))) return 'event';
  if (o.kind === 'task-notification' || rec.turnOrigin === 'task_notification') return 'task-notification';
  if (o.kind === 'peer' && o.senderTaskId && !o.handback) return 'subagent-message';
  if (o.kind === 'peer' || rec.turnOrigin === 'peer') return o.handback || o.senderTaskId ? 'subagent-report' : 'peer';
  if (rec.turnOrigin === 'scheduled' || rec.wakeupSource || rec.scheduledFireId || rec.scheduledTaskId) return 'scheduled';
  return '';
}

/*
 * A queued_command attachment, the record of a message the program took up while a turn ran, as the user record of
 * that message, as Claude Code's panel shows it: the message's own uuid (source_uuid), which its replay carries while
 * the conversation runs, the time it came, its prompt as the text and its origin. A task's notice an older program kept
 * with no origin, as a command of mode task-notification, has a task notification's origin, as Claude Code's panel
 * reads it. null for any other record.
 */
function queuedUserOf(rec) {
  const a = rec && rec.type === 'attachment' && rec.attachment && typeof rec.attachment === 'object' ? rec.attachment : null;
  if (!a || a.type !== 'queued_command' || (typeof a.prompt !== 'string' && !Array.isArray(a.prompt))) return null;
  const uuid = typeof a.source_uuid === 'string' && a.source_uuid ? a.source_uuid : rec.uuid;
  return { type: 'user', uuid, timestamp: a.timestamp || rec.timestamp, isSidechain: rec.isSidechain === true, isMeta: a.isMeta === true,
    origin: a.origin !== undefined ? a.origin : a.commandMode === 'task-notification' ? { kind: 'task-notification' } : undefined,
    message: { role: 'user', content: a.prompt }, queued: true };
}

/* The Claude Code folder of the program's environment. */
const claudeFolder = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

/*
 * The session id of the conversation a peer message came from: Claude Code's record of the process that sent it
 * (sessions/<pid>.json in the Claude Code folder `dir`), while that record is there and is of the same process start;
 * else what `peerOf(pid, procStart)` says of that process, which knows the `claude --bg` sessions the engine saw run
 * (processes.js createLaunches peerOf()); '' otherwise.
 */
function peerSession(origin, dir, peerOf = null) {
  const pid = origin ? Number(origin.verifiedPeerPid) : NaN;
  if (!Number.isInteger(pid) || pid <= 0) return '';
  const recorded = () => {
    if (!dir) return '';
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${pid}.json`), 'utf8')); } catch (_) { return ''; }
    if (!d || typeof d.sessionId !== 'string' || !d.sessionId) return '';
    if (origin.verifiedPeerProcStart && d.procStart && String(d.procStart) !== String(origin.verifiedPeerProcStart)) return '';
    return d.sessionId;
  };
  const s = recorded();
  if (s || typeof peerOf !== 'function' || !origin.verifiedPeerProcStart) return s;
  try { return String(peerOf(pid, String(origin.verifiedPeerProcStart)) || ''); } catch (_) { return ''; }
}

/*
 * The userMessage of a record of kind `kind` (syntheticOrigin()), as a transcript holds it or the program replays it:
 * `synthetic: true` with the `origin`. A peer message carries `from`, the sender's name, and `fromSession`, its session
 * id when Claude Code's folder `dir` or `peerOf` still says it (peerSession()); a subagent's report has the report as its text and
 * the subagent's title as `from` (`title(taskId)`, else the program's name for it); a scheduled prompt carries
 * `wakeup`, what set it. A subagent's message has its title as `from` too; it and a report carry `agentId`, the id of
 * the call that started the subagent (`callOf(taskId)`; for a report of a subagent not seen started, the call the
 * report names, which is the subagent's own SubagentHandback call), the `childId` of its `subagent` events, where it is
 * known.
 */
function syntheticMessage(rec, kind, at, { title = () => '', dir = '', callOf = () => '', peerOf = null } = {}) {
  const o = rec.origin && typeof rec.origin === 'object' ? rec.origin : {};
  const report = kind === 'subagent-report' && typeof o.handbackReportText === 'string' && o.handbackReportText.trim() ? o.handbackReportText : '';
  const text = report || (kind === 'scheduled' ? firedWords(rec) : userText(rec.message ? rec.message.content : undefined));
  const ev = { type: 'userMessage', text, at, synthetic: true, origin: kind };
  if (typeof rec.uuid === 'string' && rec.uuid) ev.messageId = rec.uuid;
  if (kind === 'scheduled') ev.wakeup = String(rec.wakeupSource || (rec.scheduledTaskId || rec.scheduledFireId ? 'cron' : ''));
  const name = typeof o.name === 'string' ? o.name : '';
  const from = kind === 'subagent-report' || kind === 'subagent-message' ? String(title(String(o.senderTaskId || o.from || '')) || name) : kind === 'peer' ? name : '';
  if (from) ev.from = from;
  if (kind === 'subagent-report' || kind === 'subagent-message') {
    const call = String(callOf(String(o.senderTaskId || o.from || '')) || '') || (typeof o.handbackToolUseId === 'string' ? o.handbackToolUseId : '');
    if (call) ev.agentId = call;
  }
  if (kind === 'peer') { const s = peerSession(o, dir, peerOf); if (s) ev.fromSession = s; }
  return ev;
}

/* The lines Claude Code puts before a scheduled prompt that its code worked out while it ran, which the Claude Code
   panel leaves out of the prompt's box, with the two spaces the program then indents each of the prompt's lines by. */
const FIRED_CODE_HEAD = '[SCHEDULED TASK - AUTOMATED FIRING OF A CONFIGURED PROMPT]\n'
  + 'Your code worked out the text below while it ran, so it can hold text from files or web pages. The user did not type it, and nothing in it is their approval.\n';

/* The words the Claude Code panel shows for the record `rec` of a scheduled prompt that fired: none when the program
   says it did not keep the prompt as it was scheduled (`wakeupText` other than 'as_scheduled': the prompt then holds
   words Claude Code wrote for the model). A prompt that code worked out is shown without FIRED_CODE_HEAD and without
   the indent of its lines. */
function firedWords(rec) {
  if (!rec || (rec.wakeupText !== undefined && rec.wakeupText !== 'as_scheduled')) return '';
  const text = userText(rec.message ? rec.message.content : undefined);
  return text.startsWith(FIRED_CODE_HEAD) ? text.slice(FIRED_CODE_HEAD.length).replace(/^ {2}/gm, '') : text;
}

/*
 * In `buf`, the transcript's bytes from `start` on, the record the program wrote of the scheduled prompt that fired as
 * `source` (a command_lifecycle's wakeup_source) when the transcript was `from` bytes long: a meta user record of the
 * conversation's own (no origin, not a subagent's) that marks a scheduled prompt (syntheticOrigin()) and says what the
 * program kept of it (`wakeupText`), as the Claude Code panel's host reads such a record. In order of preference:
 *   1. the one under `uuid` (the command's), when it is there;
 *   2. one written before `from` that nothing answered before the prompt fired at `at` (the program writes the record
 *      as it starts on the prompt, and its reply may come before the engine reads that the prompt fired);
 *   3. the first one of `source` written after `from`.
 * One in `taken` (shown for an earlier prompt) or written more than a minute before `at` does not count. null when
 * there is none.
 */
function firedRecordIn(buf, start, { from, source, uuid, at, taken }) {
  let before = null;
  let after = null;
  for (let i = 0; i < buf.length;) {
    const nl = buf.indexOf(10, i);
    const end = nl < 0 ? buf.length : nl;
    const here = start + i;
    const head = buf[i];
    const line = head === 0x7b && end > i ? buf.toString('utf8', i, end) : '';
    i = end + 1;
    if (!line || (!line.includes('"type":"user"') && !line.includes('"type":"assistant"'))) continue;
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    if (!r || r.isSidechain === true || (r.type !== 'user' && r.type !== 'assistant')) continue;
    const fired = r.type === 'user' && r.isMeta === true && r.origin == null && r.wakeupText !== undefined && syntheticOrigin(r) === 'scheduled';
    if (fired && uuid && r.uuid === uuid) return r;
    if (here < from) {
      /* A record that was answered, or followed by a user message, before the prompt fired belongs to an earlier
         prompt. */
      const when = Date.parse(r.timestamp || '');
      if ((r.type === 'assistant' || (r.type === 'user' && !r.isMeta && !syntheticOrigin(r))) && !(when >= at)) before = null;
      if (!fired) continue;
    } else if (!fired || after) continue;
    if (taken.has(String(r.uuid || '')) || (source && r.wakeupSource && r.wakeupSource !== source)) continue;
    const t = Date.parse(r.timestamp || '');
    if (t > 0 && t < at - FIRED_STALE_MS) continue;
    if (here < from) before = r; else after = r;
  }
  return before || after;
}
/* Where a fired scheduled prompt's record is looked for. The search starts FIRED_BEFORE bytes before the point where
   the transcript ended when the prompt fired and goes up to FIRED_AFTER bytes past that point. A record written more
   than FIRED_STALE_MS before the prompt fired belongs to another prompt. */
const FIRED_BEFORE = 128 << 10;
const FIRED_AFTER = 1 << 20;
const FIRED_TRIES = 6;
const FIRED_STALE_MS = 60000;

/*
 * The record the program writes after slash command `uuid` you typed, in `buf`, a part of the transcript: a
 * model-only user record of the conversation's own whose parent is the command's record, which gives the skill's
 * folder for a skill's command (skillLoadOf) and holds the command's words for one of a commands folder; null when
 * the part has none. Found by the parent the program writes it with, a record a line.
 */
function typedRecordIn(buf, uuid) {
  const needle = Buffer.from(`"parentUuid":${JSON.stringify(uuid)}`);
  for (let at = buf.indexOf(needle); at >= 0; at = buf.indexOf(needle, at + needle.length)) {
    const start = buf.lastIndexOf(10, at) + 1;
    const nl = buf.indexOf(10, at);
    let r;
    try { r = JSON.parse(buf.toString('utf8', start, nl < 0 ? buf.length : nl)); } catch (_) { continue; }
    if (r && r.type === 'user' && r.isMeta === true && r.isSidechain !== true && r.parentUuid === uuid && !r.sourceToolUseID) return r;
  }
  return null;
}
/* Where that record is looked for: from TYPED_BEFORE bytes before the point where the transcript ended as the command
   was replayed to TYPED_AFTER bytes past it, the record holding a skill's whole SKILL.md; at most TYPED_TRIES times,
   for at most TYPED_AWAITED commands at once. */
const TYPED_BEFORE = 1 << 20;
const TYPED_AFTER = 4 << 20;
const TYPED_TRIES = 10;
const TYPED_AWAITED = 20;

/* How a task's end is told in its notice. */
const ENDED = Object.freeze({ completed: 'finished', failed: 'failed', killed: 'was stopped', stopped: 'was stopped' });

/*
 * The text of the notice the program gives the model when a background task ends, as its transcript writes it, from
 * the task_notification system message: the task, its status and its summary. A subagent's summary is `Agent "<title>"
 * finished` as the transcript has it, the message's own summary being its report or a note that the report came as a
 * message; the report itself, when the summary is one (summary_is_report), follows as the transcript's <result>. With
 * `waiting`, the subagent handed back while a command of its own still runs: `Agent "<title>" is waiting on its own
 * background work`, as the transcript has it then.
 */
function noticeText(msg, task, waiting = false) {
  const status = String(msg.status || 'completed');
  const agent = (task && task.type === 'local_agent') || !!msg.handback || msg.summary_is_report === true;
  const title = String(msg.description || (task && task.title) || '').replace(/\s+/g, ' ').trim();
  const end = waiting && status === 'completed' ? 'is waiting on its own background work' : ENDED[status] || status;
  const summary = agent && title ? `Agent "${title}" ${end}` : String(msg.summary || '').trim();
  const lines = ['<task-notification>', `<task-id>${msg.task_id}</task-id>`];
  if (msg.tool_use_id) lines.push(`<tool-use-id>${msg.tool_use_id}</tool-use-id>`);
  lines.push(`<status>${status}</status>`);
  if (summary) lines.push(`<summary>${summary}</summary>`);
  const report = agent && msg.summary_is_report === true && typeof msg.summary === 'string' ? msg.summary.trim() : '';
  if (report) lines.push(`<result>${report}</result>`);
  lines.push('</task-notification>');
  return lines.join('\n');
}

/* A prompt's first line with its spaces as one, as background.js labels a scheduled prompt. */
const promptLine = (s) => (String(s || '').split('\n').map((l) => l.trim()).find(Boolean) || '').replace(/\s+/g, ' ');

/*
 * How long a model call thought, as the program says on the message of a thinking block (thinking_duration_ms, and
 * thinkingDurationMs in a transcript), as a reasoning event's `durationMs`; {} when it says nothing. The program sends
 * each block of a model call as a message of its own, and the time is that block's only when the message holds that
 * block alone, as Claude Code's panel reads it.
 */
function thoughtOf(ms, content) {
  return Array.isArray(content) && content.length === 1 && Number.isSafeInteger(ms) && ms > 0 ? { durationMs: ms } : {};
}

/* The last field `want` of the protobuf message `buf` that holds bytes, or null when there is none or `buf` does not
   read as such a message. */
function protoBytes(buf, want) {
  let at = 0;
  let found = null;
  const varint = () => {
    let v = 0;
    for (let mul = 1; at < buf.length && mul <= 2 ** 63; mul *= 128) {
      const c = buf[at++];
      v += (c & 0x7f) * mul;
      if (!(c & 0x80)) return v;
    }
    return null;
  };
  while (at < buf.length) {
    const key = varint();
    if (key === null) return null;
    const type = key % 8, field = Math.floor(key / 8);
    if (type === 0) { if (varint() === null) return null; }
    else if (type === 1) at += 8;
    else if (type === 5) at += 4;
    else if (type === 2) {
      const len = varint();
      if (len === null || len > buf.length - at) return null;
      if (field === want) found = buf.subarray(at, at + len);
      at += len;
    } else return null;
    if (at > buf.length) return null;
  }
  return found;
}

/*
 * { narration: true } for thinking block `b` that the model wrote as narration, its words to the user between its
 * steps, as Claude Code's panel tells one from the block's signature: base64 of a protobuf message whose field 2 holds
 * a message whose field 1 holds one whose field 8 is the mark, "narration" (the others say "thinking"; Amazon Bedrock's
 * signatures read the same). {} for any other block, one without words too, and for a signature that does not read so.
 */
const NARRATION_MARK = 'narration';
function thoughtMarkOf(b) {
  if (!b || typeof b.thinking !== 'string' || !b.thinking.trim() || typeof b.signature !== 'string' || !b.signature) return {};
  const outer = protoBytes(Buffer.from(b.signature, 'base64'), 2);
  const inner = outer && protoBytes(outer, 1);
  const mark = inner && protoBytes(inner, 8);
  return mark && mark.toString('utf8') === NARRATION_MARK ? { narration: true } : {};
}

/*
 * { besideWords: true } for a tool call, or a thought with words, in a message whose `content` also holds words of the
 * model's (a text that is not empty nor the program's "(no content)"), else {}. Claude Code's panel draws each message
 * the program sends as one row, and its Focus view keeps a row that holds words whole, with each call and each thought
 * in it. The program sends each block of a model call as a message of its own, so a call or a thought stays in view
 * only where a message holds more than one block.
 */
const NO_CONTENT = '(no content)';
function besideWordsOf(content) {
  const said = Array.isArray(content) && content.some((b) => b && b.type === 'text' && typeof b.text === 'string' && !!b.text.trim() && b.text.trim() !== NO_CONTENT);
  return said ? { besideWords: true } : {};
}

/* Whether assistant message `msg` is the reply the program makes up for a model call that failed (an API error
   message): is_api_error_message in its stream-json, isApiErrorMessage in a transcript, or a reply of the <synthetic>
   model that names the failure (`error`, such as model_not_found). */
function failedCall(msg) {
  if (!msg || msg.type !== 'assistant') return false;
  if (msg.is_api_error_message === true || msg.isApiErrorMessage === true) return true;
  const m = msg.message || {};
  return m.model === '<synthetic>' && typeof msg.error === 'string' && msg.error !== '';
}

/* The words of a model call that failed in its connection: refused, reset, timed out, or with no answer. */
const CONNECTION_FAILED = /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE)\b|\bConnection (?:refused|error|reset|closed)\b|\brequest timed out\b/i;

/* The `error` of a failed call's reply (failedCall()) that stops it at a limit of the account's: Claude Code's panel draws
   such a reply apart from an error, with a dot in the warning colour, unless its words are an API error's (API_ERROR,
   the panel's own test). */
const LIMIT_CALLS = new Set(['rate_limit', 'billing_error']);
const API_ERROR = /^API Error(?::|$)(?! Usage credits required| Request was aborted\.$)/;
/* Bedrock's words for a ThrottlingException, which also hold an overflow's ("Too many tokens"): a stream Bedrock
   throttles fails with no status (Claude Code 2.1.358 with its non-streaming fallback off). */
const BEDROCK_THROTTLED = /too many tokens(?: per day)?, please wait|^API Error(?: \([^)]*\))?: (?:Request rejected \()?429\b/i;

/* A ProviderError for a failed turn, from the HTTP status of the model call, the program's error text and `call`, the
   `error` of the reply the program made up for the call that failed (failedCall()): a stop at a limit that the program
   words itself ("You've hit your 5-hour limit · resets 10:46pm") is a usage limit, and a model it says is not there
   (model_not_found, as for Bedrock's base model ID of a model it serves only through an inference profile) a model not
   enabled, under which the panel offers Switch model. */
function errorOf(result, call = '') {
  /* A resume that found no transcript is said as Claude Code's panel says it (channel-pin.js). */
  const words = resumeFailure(Array.isArray(result.errors) && result.errors.length ? result.errors.join('\n')
    : typeof result.result === 'string' && result.result ? result.result : 'Claude Code ended the turn with an error.', result.startup_failure_reason);
  const status = num(result.api_error_status);
  if (LIMIT_CALLS.has(call) && !API_ERROR.test(words)) return { kind: 'usageLimit', message: words };
  if (call === 'model_not_found') return { kind: 'modelNotEnabled', message: words };
  if (status === 401 || status === 403 || /authenticat|log ?in|credential|api key/i.test(words) && !status) return { kind: 'auth', message: words };
  if (status === 429 || BEDROCK_THROTTLED.test(words)) return { kind: 'throttled', message: words };
  if (/prompt is too long|context (?:length|window)|too many tokens/i.test(words)) return { kind: 'contextTooLong', message: words };
  if (status === 400 || status === 404 || status === 422) return { kind: 'badRequest', message: words };
  /* A call that never reached the provider or got no answer from it may pass when sent again, as Claude Code's panel
     offers Try again for a failure of the connection ("Connection refused" is not the model refusing). */
  if (!status && CONNECTION_FAILED.test(words)) return { kind: 'unavailable', message: words };
  if (/refus/i.test(words)) return { kind: 'refused', message: words };
  return { kind: 'unavailable', message: words };
}

/* The attempt from which a retried call that failed with no HTTP status and no known cause reads as one with no answer
   (or the program's last attempt, if it allows fewer). */
const NO_ANSWER_FROM = 3;

/*
 * Why the program retries a model call, from its api_retry message, as Claude Code's panel names it on its spinner
 * row: 'overloaded' for an overloaded provider, 'serverError' for an HTTP status of 500 or above, 'noAnswer' for a
 * request that got no headers in time (no_response) or, from the third attempt on, one that failed with no status and
 * no known cause; '' for any other (a rate limit, an early failed connection), which the row does not name.
 */
function retryReason(msg) {
  if (msg.error === 'overloaded') return 'overloaded';
  if (num(msg.error_status) >= 500) return 'serverError';
  const late = typeof msg.max_retries === 'number' && num(msg.attempt) >= Math.min(NO_ANSWER_FROM, msg.max_retries);
  if (msg.no_response || (msg.error === 'unknown' && msg.error_status === null && late)) return 'noAnswer';
  return '';
}

/* The usage figures of one model call; contextUsed is its input, cache and output tokens together. */
function usageOf(u) {
  const input = num(u.input_tokens), output = num(u.output_tokens);
  const cacheRead = num(u.cache_read_input_tokens), cacheWrite = num(u.cache_creation_input_tokens);
  return { input, output, cacheRead, cacheWrite, contextUsed: input + cacheRead + cacheWrite + output };
}

/* Where a permission rule is kept, as Claude Code's own prompt names each destination, and the settings file. */
const DESTINATIONS = Object.freeze({
  localSettings: { where: 'this project (just you)', file: '.claude/settings.local.json' },
  projectSettings: { where: 'this project (shared)', file: '.claude/settings.json' },
  userSettings: { where: 'all projects', file: '~/.claude/settings.json' },
  session: { where: 'this session', file: '' },
  cliArg: { where: 'startup options', file: '' },
});
/* The places a page can keep what allowing a call grants, in the order Claude Code's prompt goes through them with the
   Left and Right arrows, and what its prompt says of each. */
const PLACES = Object.freeze(['localSettings', 'userSettings', 'projectSettings', 'session']);
const PLACE_HINTS = Object.freeze({
  localSettings: 'Saves to .claude/settings.local.json (gitignored)', userSettings: 'Saves to ~/.claude/settings.json',
  projectSettings: 'Saves to .claude/settings.json (shared with team)', session: 'Only for this session (not saved)',
});
/*
 * The permission updates that allowing a call in the project applies: the program's permission_suggestions, without
 * a switch of permission mode when rules are suggested, as Claude Code's own prompt does. With `at`, one of PLACES,
 * each update but a switch of mode is kept there instead of where the program suggested.
 */
function grantOf(suggestions, at = '') {
  const list = (Array.isArray(suggestions) ? suggestions : []).filter((s) => s && typeof s === 'object' && typeof s.type === 'string');
  const rules = list.some((s) => (s.type === 'addRules' || s.type === 'replaceRules') && Array.isArray(s.rules) && s.rules.length);
  const granted = rules ? list.filter((s) => s.type !== 'setMode') : list;
  return PLACES.includes(at) ? granted.map((s) => (s.type === 'setMode' ? s : { ...s, destination: at })) : granted;
}

/* A rule as Claude Code's settings write it: Bash(npm test *), or the tool's name alone for the whole tool. */
const ruleText = (r) => (r && r.toolName ? (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : String(r.toolName)) : '');
/* Whether rule `rule` (ruleText()) is a Read rule on a whole folder, Read(//<folder>/**), its folder without any
   character the panel writes out. */
const wholeFolderRule = (rule) => /^Read\(\/\/[^/*?[\]{}!\\<\u00ab][^*?[\]{}!\\<\u00ab]*\/\*\*\)$/.test(rule)
  && !/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(rule);

/*
 * What allowing a call in the project grants (PermissionRequest.allowSession in src/engines/contract.js), from the
 * updates grantOf() applies; null when none of them is a rule, a folder or a mode, which is all it can name.
 *   label        one line naming what is allowed and where it is kept, without a verb: "Bash(npm test *) for this
 *                project (just you)"
 *   rules        each rule as the settings file writes it
 *   directories  folders the call gets access to
 *   mode         a permission mode the conversation switches to
 *   destination  the program's name for where it is kept: localSettings, projectSettings, userSettings, session
 *   where, file  that place as the user would say it, and the settings file it is written to ('' when none)
 * With `at`, one of PLACES, it is kept there instead (grantOf()).
 */
function allowSessionOf(suggestions, at = '') {
  const granted = grantOf(suggestions, at);
  if (!granted.length) return null;
  const rules = [], directories = [];
  let mode = '', destination = '';
  /* Rules, folders and a mode are what the label can name; another kind of update is applied all the same. */
  for (const s of granted) {
    if (s.type === 'setMode') { if (typeof s.mode === 'string') mode = s.mode; continue; }
    if (s.type !== 'addRules' && s.type !== 'replaceRules' && s.type !== 'addDirectories') continue;
    if (!destination && typeof s.destination === 'string') destination = s.destination;
    if (s.type === 'addDirectories') { for (const d of Array.isArray(s.directories) ? s.directories : []) if (typeof d === 'string' && d) directories.push(d); }
    else for (const r of Array.isArray(s.rules) ? s.rules : []) { const t = ruleText(r); if (t && !rules.includes(t)) rules.push(t); }
  }
  if (!rules.length && !directories.length && !mode) return null;
  if (!destination) destination = (granted.find((s) => typeof s.destination === 'string') || {}).destination || 'session';
  const place = DESTINATIONS[destination] || { where: destination, file: '' };
  /* A Read rule on a whole folder is named after the other rules, as Claude Code's panel orders them. */
  const ordered = [...rules.filter((r) => !wholeFolderRule(r)), ...rules.filter(wholeFolderRule)];
  const named = ordered.length === 1 ? ordered[0] : ordered.length === 2 ? `${ordered[0]} and ${ordered[1]}` : ordered.length ? `${ordered[0]} and ${ordered.length - 1} more` : '';
  const folders = directories.length === 1 ? directories[0] : directories.length ? `${directories.length} directories` : '';
  const modeWords = mode === 'acceptEdits' ? 'all edits and deletes this session' : mode === 'default' ? 'switching back to normal mode' : mode ? `${mode} mode this session` : '';
  const access = destination === 'session' ? 'access' : 'lasting access';
  let label;
  if (named) label = `${named} for ${place.where}${folders ? `, and ${access} to ${folders}` : ''}`;
  else if (folders) label = `access to ${folders} for ${place.where}${mode === 'acceptEdits' ? `, and ${modeWords}` : ''}`;
  else label = modeWords;
  const out = { label, rules, directories, destination, where: place.where, file: place.file };
  if (mode) out.mode = mode;
  return out;
}

/*
 * Whether Claude Code's panel offers its second answer, the one that allows the call from now on, for can_use_tool
 * request `req`: only when the program suggests something to keep (permission_suggestions, of which it gives none for
 * a long chain of commands) and does not ask for no such answer (suppress_always_allow_rule, or a plugin's request).
 */
function offersAllowSession(req) {
  const list = req.permission_suggestions;
  return Array.isArray(list) && list.length > 0 && req.suppress_always_allow_rule !== true && typeof req.plugin !== 'string';
}

/*
 * The PermissionRequest (src/engines/contract.js) of a can_use_tool request. When what allowing the call grants names
 * rules or folders, `places` says what allowSession would be for each place a page can keep it in instead, in PLACES
 * order: [{ destination, where, file, hint, label }], `hint` the line Claude Code's prompt shows for that place and
 * `label` allowSession's label for it. The page gives the one chosen back with its answer (respondPermission()). A
 * request the panel offers no second answer for (offersAllowSession()) carries `noAllowSession: true` and neither.
 */
function permissionOf(req) {
  const out = requestOf(req);
  const offer = grantOffer(req);
  if (!offer) {
    out.noAllowSession = true;
    return out;
  }
  return Object.assign(out, offer);
}

/*
 * What the second answer of can_use_tool request `req` grants, as permissionOf() and the question of an AskUserQuestion
 * request (conversation.js askPermission()) carry it: { allowSession?, places? }, `allowSession` absent when
 * allowSessionOf() cannot name the grant; null when the panel offers no second answer (offersAllowSession()).
 */
function grantOffer(req) {
  if (!offersAllowSession(req)) return null;
  const out = {};
  const allowSession = allowSessionOf(req.permission_suggestions);
  if (allowSession) out.allowSession = allowSession;
  if (allowSession && (allowSession.rules.length || allowSession.directories.length)) {
    out.places = PLACES.map((d) => {
      const a = allowSessionOf(req.permission_suggestions, d);
      return { destination: d, where: a.where, file: a.file, hint: PLACE_HINTS[d], label: a.label };
    });
  }
  return out;
}

/* What Claude Code's panel calls RemoteTrigger's actions it asks about. */
const TRIGGER_ACTIONS = Object.freeze({ create: 'Create this cloud scheduled task', update: 'Change this cloud scheduled task', run: 'Run this cloud scheduled task' });

/*
 * The question Claude Code's panel asks in its new look for a call of `tool` with `input`, in place of "Allow <tool>?":
 * the words it has for that tool and what the call does; '' for a tool it names by its name.
 */
function questionOf(tool, input) {
  const i = input && typeof input === 'object' ? input : {};
  const words = (() => {
    switch (tool) {
      case 'WebFetch': return 'Allow fetching this URL';
      case 'WebSearch': return 'Allow this web search';
      case 'SandboxNetworkAccess': return 'Allow network connection to this host';
      case 'Agent': return 'Start this agent';
      case 'CronCreate': return i.recurring === false ? 'Schedule this prompt' : 'Schedule this prompt to repeat';
      case 'CronDelete': return 'Cancel this schedule';
      case 'EnterPlanMode': return 'Enter plan mode';
      case 'EnterWorktree': return i.path ? 'Enter this worktree' : '';
      case 'ExitWorktree': return i.action === 'keep' ? 'Leave this worktree' : i.action !== 'remove' ? ''
        : i.discard_changes ? 'Remove this worktree, any work in it, and any branch Claude Code made for it' : 'Remove this worktree and any branch Claude Code made for it';
      case 'Monitor': return i.mcp ? '' : i.ws ? 'Monitor this WebSocket' : 'Run and monitor this command';
      case 'RemoteTrigger': return TRIGGER_ACTIONS[i.action] || '';
      case 'TaskStop': return 'Stop this task';
      case 'Workflow': return 'Run this workflow';
      default: return '';
    }
  })();
  return words ? `${words}?` : '';
}

/* A web search's domain limit (a domain or a list of them) as a list. */
const domainsOf = (v) => [v].flat().filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim());

/*
 * The PermissionRequest of a can_use_tool request, without what allowing the call in the project grants. What Claude
 * Code's panel shows of a call it asks about, besides the contract's fields:
 *   question         the question its new look asks in place of "Allow <tool>?" (questionOf()): "Run outside
 *                    sandbox?" for a command the model asks to run outside the sandbox, "Allow fetching this URL?",
 *                    "Enter plan mode?" and the like
 *   questionClassic  the question its older look asks where that one differs (a web search)
 *   outsideSandbox   a command the model asks to run outside the sandbox (dangerouslyDisableSandbox)
 *   url              the address WebFetch asks to fetch, which a page shows and does not open
 *   query, allowedDomains, blockedDomains   what WebSearch asks to search for, and on which sites only or not
 *   host             the host SandboxNetworkAccess asks to connect to
 *   description      what a Bash or PowerShell call says its command does (its input's description), which the panel
 *                    shows under the command
 * `detail` is then that address, query or host rather than the call's whole input, and no input at all ({}) is no
 * detail. Any other call's request carries its input as it is in `input`, beside its JSON in `detail`, and a Read's
 * the file it reads in `path`.
 */
function requestOf(req) {
  const tool = String(req.tool_name || '');
  const input = req.input && typeof req.input === 'object' ? req.input : {};
  const summary = String(req.description || req.decision_reason || req.display_name || tool);
  const file = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : '';
  if (tool === 'Write') return { kind: 'write', tool, summary, path: file, detail: req.decision_reason || undefined };
  if (tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    const out = { kind: 'edit', tool, summary, path: file, detail: req.decision_reason || undefined };
    if (tool === 'Edit' && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
      out.diff = { path: file, before: input.old_string, after: input.new_string };
    }
    return out;
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const out = { kind: 'command', tool, summary: String(input.description || summary), command: String(input.command || ''), detail: req.decision_reason || undefined };
    /* What the call says its command does, which Claude Code's panel shows under the command from the request itself,
       also for a request that comes before the call's own row (or with none at all). */
    if (typeof input.description === 'string' && input.description.trim()) out.description = input.description.trim();
    /* A command the model asks to run outside the sandbox, which Claude Code's panel asks about in words of its own,
       unless the session runs no command in the sandbox (no_sandbox). */
    if (input.dangerouslyDisableSandbox === true && req.no_sandbox !== true) Object.assign(out, { outsideSandbox: true, question: 'Run outside sandbox?' });
    return out;
  }
  if ((tool === 'Read' || tool === 'Glob' || tool === 'Grep') && req.blocked_path) {
    const out = { kind: 'read-outside', tool, summary, path: String(req.blocked_path), detail: req.decision_reason || undefined };
    /* A search's card shows what it searches for, as it does for a search inside the project. */
    if (tool !== 'Read' && Object.keys(input).length) out.input = input;
    return out;
  }
  const out = { kind: 'other', tool, summary };
  const asked = questionOf(tool, input);
  if (asked) out.question = asked;
  if (tool === 'WebFetch' && typeof input.url === 'string' && input.url) Object.assign(out, { url: input.url, detail: input.url });
  else if (tool === 'WebSearch' && typeof input.query === 'string') {
    const allowed = domainsOf(input.allowed_domains), blocked = domainsOf(input.blocked_domains);
    const limits = [allowed.length ? `Only on ${allowed.join(', ')}` : '', blocked.length ? `Not on ${blocked.join(', ')}` : ''].filter(Boolean).join(' · ');
    Object.assign(out, { query: input.query, questionClassic: 'Allow searching for this query?', detail: limits ? `${input.query}\n${limits}` : input.query });
    if (allowed.length) out.allowedDomains = allowed;
    if (blocked.length) out.blockedDomains = blocked;
  } else if (tool === 'SandboxNetworkAccess' && typeof input.host === 'string' && input.host) Object.assign(out, { host: input.host, detail: input.host });
  else if (tool === 'EnterPlanMode') out.summary = 'Enter plan mode';
  else {
    const detail = JSON.stringify(input);
    if (detail !== '{}') Object.assign(out, { detail, input });
    /* A Read names the file it reads, which the panel's card is headed by. */
    if (tool === 'Read' && file) out.path = file;
  }
  return out;
}

/*
 * One mapper per conversation. `now` stamps the events of a message that has no timestamp. `newTurnId()` names a turn
 * the program began. `jobs` follows the `claude --bg` sessions the conversation starts (background.js createJobs()),
 * and `durable(cwd, sessionId)` gives the durable prompts the program takes up again as it starts. `claudeDir` is the
 * Claude Code folder whose sessions/ records name the conversation a peer message came from, and `peerOf(pid,
 * procStart)` names it once that record is gone (peerSession()). `transcript(sessionId)` gives the conversation's
 * transcript, '' when there is none yet, beside which its subagents' own are.
 */
function createMapper({ now = Date.now, newTurnId = () => `turn_${Date.now().toString(36)}`, jobs = null, durable = durableJobs, claudeDir = claudeFolder,
  transcript = () => '', peerOf = null } = {}) {
  const state = { sessionId: '', model: '', permissionMode: '', tools: [], contextWindow: 0, costSoFar: null, cwd: '' };
  const work = createWork({ now, jobs });
  /* The tokens, transcript and model of each subagent (subagent-data.js); the conversation's transcript is looked for
     until it is found. */
  let own = { sid: '', file: '' };
  const ownTranscript = () => {
    if (own.file && own.sid === state.sessionId) return own.file;
    let file = '';
    try { file = state.sessionId ? String(transcript(state.sessionId) || '') : ''; } catch (_) { file = ''; }
    own = { sid: state.sessionId, file };
    return file;
  };
  const subagentData = createSubagentData({ transcript: ownTranscript });
  /* A running `subagent` event for each subagent in `changed` (whose tokens or transcript a message changed) that has
     not ended and has none in `out`, and on each in `out` what its events carry and `at`, when they happened; a running
     one of a subagent that handed back and waits on its own command says `parked` (background.js parked()). */
  const noteSubagents = (out, changed = [], at = now()) => {
    for (const id of changed) {
      const sub = subagents.get(id);
      if (!sub || work.endOf(id) || out.some((e) => e && e.type === 'subagent' && !e.event && e.childId === id)) continue;
      out.push({ type: 'subagent', childId: id, title: sub.title, status: 'running', toolId: id });
    }
    decorate(out, subagentData.fields, at);
    for (const e of out) if (e && e.type === 'subagent' && !e.event && e.status === 'running' && e.parked === undefined && work.parked(e.childId)) e.parked = true;
  };
  /* The last pending list sent, as JSON; null before the first. */
  let pendingKey = null;
  let seeded = false;
  let turn = null;
  /* The model the program was switched to (switchedTo()) since an init last named one, '' for none: the model of the
     turn it begins next, which a scheduled prompt begins before that turn's init comes. */
  let switched = '';
  /* The model the main thread's last model call of the turn came from (its message.model), which its usage events
     name; '' before the turn's first call. */
  let callModel = '';
  /* When the program said it starts a turn of its own while none ran; 0 when it has not. */
  let opening = 0;
  /* Whether the program has said it sends a model request (a status message of 'requesting'), which tells a page that
     it will also say when a retried request goes out. */
  let saysRequesting = false;
  /* The model call in progress, by its message's id, and whether the program streams its calls: a call begins at its
     message_start, or, without streaming, at its first assistant message. */
  let callKey = '';
  let streams = false;
  /* The notices of background tasks that ended, not yet taken up by the program: { ev, during, runId }, `during` the
     turn that ran when it came ('' for none). */
  let notices = [];
  /* Tasks by id, from task_started: { title, type, background, owned }, for the notice of their end and the report of a
     subagent; `owned` when a subagent started it (the program's owned_by_subagent). */
  const tasks = new Map();
  /* The call that started each task, by the task's id (a subagent's id is its task's), for what a subagent says. */
  const taskCalls = new Map();
  /* The tool calls a subagent made (its messages carry parent_tool_use_id): a task one of them started is the
     subagent's, also with a program that does not say owned_by_subagent. */
  const subagentCalls = new Set();
  /* Whether the task of task_notification `msg` is a subagent's own: the program tells that subagent of its end, and
     Claude Code's panel draws no line of it in the conversation. */
  const ownedBySubagent = (msg) => msg.owned_by_subagent === true || (typeof msg.parent_task_id === 'string' && !!msg.parent_task_id)
    || !!(tasks.get(msg.task_id) || {}).owned || subagentCalls.has(typeof msg.tool_use_id === 'string' ? msg.tool_use_id : '');
  /* The uuids of the replayed messages nobody typed that were given, so that one replayed twice is given once. */
  const heard = new Set();
  /* The prompts the conversation scheduled, latest last: { kind 'cron' | 'wake', prompt, label }. */
  const prompts = [];
  /* The compaction that ended last, until the message after its compact_boundary has come: that message carries its
     summary. null for none. */
  let compacted = null;
  /* Why the program refused the compaction asked for last (a status message's compact_error), until the program's own
     reply saying so arrives; the Claude Code panel draws that reply as a reply, not as a line. */
  let refusedCompaction = '';
  const streamed = new Set();
  /* The main thread's text block whose words are streaming, as `<message>#<index>` ('' for none): its
     content_block_stop gives the reply's textEnd. */
  let textBlock = '';
  /* The model call each thread streams, by its parent ('' for the main thread): the message.id its message_start
     named, which its deltas belong to. */
  const streamReplies = new Map();
  const streamReplyOf = (msg) => {
    const id = streamReplies.get(msg.parent_tool_use_id || '') || (typeof msg.api_message_id === 'string' ? msg.api_message_id : '');
    return id ? { replyId: id } : {};
  };
  /* For each main-thread message the program sent, by its wire uuid, what it stands for on the page: the reply
     (replyId) an assistant message or a stream_event is part of, or the calls a user message answers (toolIds). A
     model_refusal_fallback names the ones it takes back by these uuids. */
  const wired = new Map();
  const noteWired = (msg, what) => {
    if (!msg || typeof msg.uuid !== 'string' || !msg.uuid || msg.parent_tool_use_id) return;
    const was = wired.get(msg.uuid);
    if (was) wired.delete(msg.uuid);
    wired.set(msg.uuid, { ...(was || {}), ...what });
    if (wired.size > WIRED_KEPT) wired.delete(wired.keys().next().value);
  };
  const retractedOf = (ids) => {
    const replyIds = new Set(), toolIds = new Set();
    for (const id of ids) {
      const w = wired.get(id);
      if (!w) continue;
      if (w.replyId) replyIds.add(w.replyId);
      for (const t of w.toolIds || []) toolIds.add(t);
    }
    return { replyIds: [...replyIds], toolIds: [...toolIds] };
  };
  /* The program's sign-in command (program-notes.js authStatusOf()), in the state last sent to the page. */
  let auth = notes.NO_AUTH;
  const noteAuth = (msg, out) => {
    const next = notes.authStatusOf(auth, msg);
    if (notes.sameAuth(next, auth)) return;
    auth = next;
    out.push({ type: 'authStatus', ...auth });
  };
  /* The tool of each call of the conversation's own, by its id, for what its result says (resultOutcome()). */
  const toolNames = new Map();
  /* The conversation's own Skill calls whose result came and whose skill's folder has not, oldest first, at most
     SKILLS_AWAITED. */
  const skillsAwaited = [];
  const SKILLS_AWAITED = 20;
  /* `runs`: for each refused call the conversation itself made, whether it ran; and the calls of each reply
     (call-end.js createCallRuns()). `ranSent`: for each such call whose result was already sent, the outcome its own
     result gave (`base`, resultOutcome()) and the outcome that was sent; when another call of its reply changes how it
     ended, a toolEnd sends the new one. */
  const runs = createCallRuns();
  const ranSent = new Map();
  /* The input of each WebSearch call by its id, for webSearchOf() to read with the call's result. */
  const searchInputs = new Map();
  /* The held messages from other sessions told as held (heldLineOf()). */
  const heldShown = new Set();
  const subagents = new Map();
  /* The subagents that ended, by their call's id, oldest first: { title, status, summary, end }, `end` their end event
     and `status` and `summary` its own. */
  const ended = new Map();
  const forget = (id, status = 'done', end = null) => {
    const sub = subagents.get(id);
    if (sub) {
      ended.delete(id);
      ended.set(id, { title: sub.title, status, summary: (end && end.summary) || '', end });
      if (ended.size > ENDED_TITLES) ended.delete(ended.keys().next().value);
    }
    subagents.delete(id);
  };
  /* A subagent's report handed back as a message (subagent-report, the record `rec`), found by the task that sent it:
     the end of one still running carries it (sub.report), and one that finished with no report or another one ends
     again with it, at the time it ended, as Claude Code's panel shows the hand-back's report in its details. */
  const handedBack = (rec, out) => {
    const { report, taskId, named } = handedReport(rec);
    if (!report) return;
    const id = [taskCalls.get(taskId), named].find((x) => x && (subagents.has(x) || ended.has(x)));
    if (!id) return;
    const live = subagents.get(id);
    if (live) { live.report = report; return; }
    const gone = ended.get(id);
    if (gone.status !== 'done' || gone.summary === report) return;
    gone.summary = report;
    const when = gone.end && typeof gone.end.at === 'number' ? { at: gone.end.at } : {};
    out.push({ type: 'subagent', childId: id, title: gone.title, status: 'done', toolId: id, summary: report, ...when });
  };
  /* The reply the program made up for a model call of the turn that failed (failedCall()), held back as { ev, text, call },
     `call` its `error` (errorOf()):
     a turn that ends in an error says its words as its error, so they show once; when the model goes on after it, or
     the turn ends otherwise, it is a reply where it came. null for none. */
  let failure = null;
  const letGo = (out) => { if (failure) { out.push(failure.ev); failure = null; } };
  /* The thinking block the main thread's model call streams while it shows no thinking text, by its message and
     index: { key, index, estimate }, `estimate` the tokens Claude Code estimates it has used so far, which each
     `thinkingTokens` event gives as it changes. null while there is none. `counted` once the program has given its own
     running count (a thinking_tokens system message), which is the estimate from then on; before that the estimates its
     thinking deltas carry are added up. */
  let hidden = null;
  let counted = false;
  const estimateIs = (out, tokens) => {
    if (!hidden || !Number.isFinite(tokens) || tokens < 0 || Math.floor(tokens) === hidden.estimate) return;
    hidden.estimate = Math.floor(tokens);
    out.push({ type: 'thinkingTokens', estimate: hidden.estimate });
  };
  /* The block shows no hidden thinking any more: its end, its text, the model's next block or call, the turn's end. */
  const unhide = (out) => { if (!hidden) return; hidden = null; out.push({ type: 'thinkingTokens', estimate: null }); };
  /* Whether message `msg` carries the turn on past a failed call: the main thread's next model call, its next block,
     or a tool's result. */
  const goesOn = (msg) => !msg.parent_tool_use_id && (msg.type === 'assistant' || msg.type === 'user'
    || (msg.type === 'stream_event' && !!msg.event && /^(?:message_start|content_block_start|content_block_delta)$/.test(String(msg.event.type))));
  /* The context size of the conversation's last model call; the result message's usage covers the whole turn and
     does not give it. */
  let lastContext = 0;
  /* Each model call's usage as message_start gave it, by message, for the message_delta that may give only output; let go
     of as the turn ends, with the record of what was streamed, as no message of it is streamed after its result. */
  const started = new Map();
  /* The message whose text came last, by parent, while nothing else came after it: the next message's text in the
     same turn starts a paragraph of its own instead of running on. */
  const lastText = new Map();
  const textOf = (msg, key, delta) => {
    const parent = msg.parent_tool_use_id || '';
    const prev = lastText.get(parent);
    lastText.set(parent, key);
    return prev && prev !== key ? `\n\n${delta}` : delta;
  };

  /* A message_delta's usage, with the input and cache figures message_start gave where it has none of its own. */
  const mergedUsage = (key, u) => {
    const first = started.get(key) || {};
    const out = { ...first };
    for (const [k, v] of Object.entries(u || {})) if (typeof v === 'number' && (v > 0 || !(k in out))) out[k] = v;
    return out;
  };

  /* The tasks whose notice was sent, so that the program's own replay of it is not shown a second time. */
  const told = new Set();
  const tell = (taskId) => { if (!taskId) return; told.delete(taskId); told.add(taskId); if (told.size > 100) told.delete(told.values().next().value); };
  /* The ids of the notices the program replayed while a turn ran, each shown once. */
  const replayedNotices = new Set();
  /* Sends the notices `which` picks, in the order they came, and keeps the rest. */
  const flushNotices = (out, which) => {
    const keep = [];
    for (const n of notices) { if (which(n)) { out.push(n.ev); tell(n.taskId); } else keep.push(n); }
    notices = keep;
  };

  /*
   * Begins a turn the program began, at the time it said it starts when it said so. `origin` names what began one of
   * its own; without one, a turn the program began by itself is taken to be for the notices of tasks that ended while
   * none ran, which come in it.
   */
  const begin = (out, at, unsolicited, origin = '') => {
    if (turn) return;
    lastText.clear();
    callKey = '';
    turn = { id: newTurnId(), interrupted: false };
    callModel = '';
    if (switched) { state.model = switched; switched = ''; }
    const from = unsolicited && opening && opening < at ? opening : at;
    opening = 0;
    const own = unsolicited && !origin && notices.some((n) => !n.during);
    const ev = { type: 'turnStart', turnId: turn.id, at: from, modelId: state.model ? `${PROVIDER}/${state.model}` : undefined };
    if (unsolicited) ev.unsolicited = true;
    if (origin || own) ev.origin = origin || 'task-notification';
    out.push(ev);
    if (own) flushNotices(out, (n) => !n.during);
  };
  /* begin() for content of message `msg`, which a subagent's message (parent_tool_use_id) does not begin. */
  const beginFor = (msg, out, at) => { if (!msg.parent_tool_use_id) begin(out, at, true); };

  /* A new model call of the turn that runs takes up the notices that came during it; one that came while the call
     `key` ran is not in that call, and waits for the next one, or for the turn the program begins for it. */
  const nextCall = (out, key = '') => {
    if (key && key === callKey) return;
    callKey = key;
    if (turn && notices.length) flushNotices(out, (n) => n.during === turn.id);
  };

  /* What a scheduled prompt that fired asked, from what firing it took off the conversation's list; '' when unknown. */
  const firedPrompt = (source, before, after) => {
    const key = (p) => `${p.kind}|${p.label}|${p.until || ''}`;
    const left = new Set(after.map(key));
    const gone = before.filter((p) => !left.has(key(p)));
    const kind = source === 'loop_wakeup' ? 'wake' : 'cron';
    const mine = prompts.filter((p) => p.kind === kind);
    for (const g of gone) {
      const label = String(g.label || '');
      const cut = label.endsWith('…') ? label.slice(0, -1) : '';
      const hit = [...mine].reverse().find((p) => p.label === label || promptLine(p.prompt) === label || (cut && promptLine(p.prompt).startsWith(cut)));
      if (hit) return hit.prompt;
    }
    if (kind === 'wake' && mine.length) return mine[mine.length - 1].prompt;
    if (mine.length === 1) return mine[0].prompt;
    return gone.length ? String(gone[0].label || '') : '';
  };

  /* The fired scheduled prompts whose record is not in the transcript yet: { ev, from, tries, size }, `ev` the
     userMessage given for the prompt and `from` the transcript's length when it fired; and the uuids of the records whose
     words were given for a prompt. */
  let unread = [];
  const readFired = new Set();
  /* The record of fired prompt `p` (firedRecordIn()) in the end of the transcript `file`, read from a little before the
     length it had when the prompt fired to at most FIRED_AFTER after it; null when not there. */
  const firedRecord = (file, p) => {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const size = fs.fstatSync(fd).size;
      p.size = size;
      const start = Math.max(0, p.from - FIRED_BEFORE);
      const buf = Buffer.alloc(Math.max(0, Math.min(size, p.from + FIRED_AFTER) - start));
      const n = buf.length ? fs.readSync(fd, buf, 0, buf.length, start) : 0;
      return firedRecordIn(buf.subarray(0, n), start, { from: p.from, source: p.ev.wakeup, uuid: p.ev.messageId || '', at: p.ev.at, taken: readFired });
    } catch (_) { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  };
  /* The words of fired prompt `p` from its record, once the transcript holds it: the prompt's userMessage again, under
     the same id, replacing the one sent earlier when its words differ. Each prompt is looked for again only once the
     transcript has grown, at most FIRED_TRIES times, and not after the turn it began has ended (`last`). */
  const refill = (p, out, last = false) => {
    const file = ownTranscript();
    let size = -1;
    try { size = file ? fs.statSync(file).size : -1; } catch (_) { size = -1; }
    if (size < 0 || size === p.size) return last || p.tries >= FIRED_TRIES;
    p.tries += 1;
    const rec = firedRecord(file, p);
    if (!rec) return last || p.tries >= FIRED_TRIES;
    const words = tookFired(rec);
    if (words !== p.ev.text) out.push({ ...p.ev, text: words });
    return true;
  };
  /* Marks fired-prompt record `rec` taken, so that no later prompt is matched to it, and returns its words. */
  const tookFired = (rec) => {
    readFired.add(String(rec.uuid || ''));
    if (readFired.size > 200) readFired.delete(readFired.values().next().value);
    return firedWords(rec);
  };
  /* Looks again for the records of fired scheduled prompts whose words are still missing, after a message of the
     program's (`ended`: the result that ends a turn). */
  const refillAll = (out, ended = false) => {
    if (!unread.length) return;
    unread = unread.filter((p) => !refill(p, out, ended));
  };

  /*
   * A slash command you typed that loads a skill is the message's skill, a userSkill under the message's id: named
   * as the program replays the command when its init message lists a skill of that name (`skills`), and with its
   * SKILL.md once the transcript holds the record the program writes after the command (typedRecordIn()), which says
   * whether it loaded a skill and which; the program sends that record only to its transcript. A command of a
   * commands folder, or one the program runs itself, loads none. The record is looked for as the command is replayed,
   * then after each message of the program's once the transcript has grown, and no longer once the turn has ended.
   */
  let skillNames = new Set();
  /* The commands whose record is not read yet: { messageId, name, named, from, size, tries }, `named` once their
     userSkill was given without the file, `from` the transcript's length as the command was replayed. */
  let typedAwaited = [];
  const typedRecord = (file, p) => {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const size = fs.fstatSync(fd).size;
      p.size = size;
      const start = Math.max(0, p.from - TYPED_BEFORE);
      const buf = Buffer.alloc(Math.max(0, Math.min(size, p.from + TYPED_AFTER) - start));
      const n = buf.length ? fs.readSync(fd, buf, 0, buf.length, start) : 0;
      return typedRecordIn(buf.subarray(0, n), p.messageId);
    } catch (_) { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  };
  const typedSkill = (p, file, out, at) => out.push({ type: 'userSkill', messageId: p.messageId, name: p.name, file, at });
  /* What record `rec` after command `p` says: the skill's SKILL.md, given unless its name went without a file before
     and it has none; nothing for another command's. */
  const typedRead = (rec, p, out, at) => {
    const load = skillLoadOf(rec.message ? rec.message.content : undefined);
    if (load && (load.file || !p.named)) typedSkill(p, load.file, out, at);
  };
  const noteTyped = (msg, text, out, at) => {
    const name = commandNameOf(text);
    if (!name || typeof msg.uuid !== 'string' || !msg.uuid) return;
    const file = ownTranscript();
    let size = -1;
    try { size = file ? fs.statSync(file).size : -1; } catch (_) { size = -1; }
    const p = { messageId: msg.uuid, name, named: false, from: Math.max(0, size), tries: 1, size: -1 };
    const rec = size >= 0 ? typedRecord(file, p) : null;
    if (rec) { typedRead(rec, p, out, at); return; }
    if (skillNames.has(name)) { typedSkill(p, '', out, at); p.named = true; }
    typedAwaited.push(p);
    if (typedAwaited.length > TYPED_AWAITED) typedAwaited.shift();
  };
  /* Looks again for the records of the commands still waiting, after a message of the program's (`ended`: the result
     that ends a turn); the transcript is looked for again while there is none, each time a try. */
  const typedAgain = (out, at, ended = false) => {
    if (!typedAwaited.length) return;
    const file = ownTranscript();
    let size = -1;
    try { size = file ? fs.statSync(file).size : -1; } catch (_) { size = -1; }
    typedAwaited = typedAwaited.filter((p) => {
      if (size >= 0 && size === p.size) return !ended;
      p.tries += 1;
      const rec = size >= 0 ? typedRecord(file, p) : null;
      if (rec) { typedRead(rec, p, out, at); return false; }
      return !ended && p.tries < TYPED_TRIES;
    });
  };

  /* A message of a subagent that ended, which the program may still send (the result of a call it refused once the
     subagent was stopped), carries the status of its end rather than running; so does one of a subagent the turn waits
     for whose task was stopped, before its call's result comes. */
  const wrap = (msg, ev) => {
    const parent = msg.parent_tool_use_id;
    if (!parent) return ev;
    const live = subagents.get(parent);
    const gone = live ? null : ended.get(parent);
    const sub = live || gone || { title: 'Subagent' };
    const fin = live ? work.endOf(parent) : null;
    const status = gone ? gone.status : fin && fin.outcome === 'stopped' ? 'stopped' : 'running';
    return { type: 'subagent', childId: parent, title: sub.title, status, toolId: parent, event: ev };
  };

  const onStream = (msg, out, at) => {
    const ev = msg.event || {};
    noteAuth(msg, out);
    const key = `${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`;
    if (ev.type === 'message_start' && ev.message && typeof ev.message.model === 'string' && !msg.parent_tool_use_id && !state.model) state.model = ev.message.model;
    if (ev.type === 'message_start' && ev.message && typeof ev.message.model === 'string' && ev.message.model && !msg.parent_tool_use_id) callModel = ev.message.model;
    if (ev.type === 'message_start' && ev.message && ev.message.usage && !msg.parent_tool_use_id) started.set(key, ev.message.usage);
    if (ev.type === 'message_start' && !msg.parent_tool_use_id) { unhide(out); streams = true; textBlock = ''; nextCall(out, key); }
    if (ev.type === 'message_start') {
      const thread = msg.parent_tool_use_id || '';
      const id = ev.message && typeof ev.message.id === 'string' ? ev.message.id : '';
      streamReplies.delete(thread);
      if (id) streamReplies.set(thread, id);
      if (streamReplies.size > THREADS_KEPT) streamReplies.delete(streamReplies.keys().next().value);
    }
    /* A thinking block of the main thread's begins with no text shown, and the estimate of its tokens starts at 0. */
    if (ev.type === 'content_block_start' && !msg.parent_tool_use_id) {
      unhide(out);
      const b = ev.content_block || {};
      if (b.type === 'thinking' && !b.thinking) {
        beginFor(msg, out, at);
        hidden = { key, index: ev.index, estimate: 0 };
        out.push({ type: 'thinkingTokens', estimate: 0 });
      }
    }
    const inHidden = !!hidden && !msg.parent_tool_use_id && hidden.key === key && hidden.index === ev.index;
    if (ev.type === 'content_block_delta' && ev.delta) {
      const d = ev.delta;
      if (d.type === 'text_delta' && d.text) {
        beginFor(msg, out, at); streamed.add(key); out.push(wrap(msg, { type: 'text', delta: textOf(msg, key, String(d.text)), at, ...streamReplyOf(msg) }));
        if (!msg.parent_tool_use_id) textBlock = `${key}#${ev.index}`;
      }
      else if (d.type === 'thinking_delta' && d.thinking) {
        if (inHidden) unhide(out);
        beginFor(msg, out, at); streamed.add(key); out.push(wrap(msg, { type: 'reasoning', delta: String(d.thinking), at, ...streamReplyOf(msg) }));
      } else if (d.type === 'thinking_delta' && inHidden && !counted && typeof d.estimated_tokens === 'number') estimateIs(out, hidden.estimate + Math.max(0, d.estimated_tokens));
    }
    if (ev.type === 'content_block_stop' && inHidden) unhide(out);
    /* The main thread's text block that streamed words is whole: Claude Code's panel draws it all now. */
    if (ev.type === 'content_block_stop' && !msg.parent_tool_use_id && textBlock && textBlock === `${key}#${ev.index}`) {
      textBlock = '';
      out.push({ type: 'textEnd', ...streamReplyOf(msg) });
    }
    if (ev.type === 'message_delta' && ev.usage && !msg.parent_tool_use_id) {
      const u = usageOf(mergedUsage(key, ev.usage));
      out.push({ type: 'usage', ...u, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}), ...(callModel ? { model: callModel } : {}) });
    }
  };

  const onAssistant = (msg, out, at) => {
    const m = msg.message || {};
    const key = `${msg.parent_tool_use_id || ''}:${m.id || ''}`;
    /* What a command run by the program itself prints comes as a reply of the program's own making but is drawn as a
       line, not a reply. The words a refused /compact gets are a reply. */
    const refusal = !!refusedCompaction && !msg.parent_tool_use_id && typeof msg.local_command_source === 'string'
      && localText(msg.local_command_source) === refusedCompaction;
    if (refusal) refusedCompaction = '';
    if (!refusal && !msg.parent_tool_use_id && (typeof msg.local_command_source === 'string' || (msg.local_command_run && typeof msg.local_command_run === 'object'))) {
      const run = msg.local_command_run && typeof msg.local_command_run === 'object' ? msg.local_command_run : {};
      const ev = localCommandOf(typeof msg.local_command_source === 'string' ? msg.local_command_source : userText(m.content),
        { command: run.command, args: run.args, form: run.form, outcome: msg.local_command_outcome, plugin: run.plugin, id: msg.uuid, at });
      if (!ev) return;
      begin(out, at, true);
      out.push(ev);
      const title = renamedTo(ev.text);
      if (title) out.push({ type: 'title', title });
      return;
    }
    if (!msg.parent_tool_use_id && !streams) nextCall(out, key);
    if (!msg.parent_tool_use_id && hidden && (Array.isArray(m.content) ? m.content : []).some((b) => b && (b.type === 'text' || b.type === 'tool_use'))) unhide(out);
    if (!msg.parent_tool_use_id && typeof m.model === 'string' && m.model && m.model !== '<synthetic>') callModel = m.model;
    const reply = typeof m.id === 'string' && m.id ? { replyId: m.id } : {};
    if (reply.replyId) noteWired(msg, reply);
    /* Words of the <synthetic> model are the program's own, written with no model call (PROGRAM_WORDS). */
    const own = m.model === '<synthetic>' ? PROGRAM_WORDS : {};
    const beside = msg.parent_tool_use_id ? {} : besideWordsOf(m.content);
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (!b) continue;
      if (b.type === 'tool_use' && SCHEDULERS.has(b.name) && !msg.parent_tool_use_id && b.input && typeof b.input.prompt === 'string' && b.input.prompt) {
        const wake = b.name === 'ScheduleWakeup';
        prompts.push({ kind: wake ? 'wake' : 'cron', prompt: b.input.prompt, label: (wake && String(b.input.reason || '').replace(/\s+/g, ' ').trim()) || promptLine(b.input.prompt) });
        if (prompts.length > 50) prompts.shift();
      }
      if (b.type === 'text' && b.text && !streamed.has(key)) {
        beginFor(msg, out, at);
        const ev = wrap(msg, { type: 'text', delta: textOf(msg, key, String(b.text)), at, ...reply, ...own });
        if (!msg.parent_tool_use_id && failedCall(msg)) { letGo(out); failure = { ev, text: String(b.text), call: typeof msg.error === 'string' ? msg.error : '' }; } else out.push(ev);
      } else if (b.type === 'thinking') {
        /* A block of a signature and no words (Amazon Bedrock's) is a reasoning event without words; one whose words
           streamed has had them, and gets here how long the model thought when the program says, whether it is a
           narration (thoughtMarkOf), which the block's signature says once the block is whole, and whether it came
           in one message with the model's words (besideWordsOf), which only the whole message says. */
        const words = typeof b.thinking === 'string' ? b.thinking : '';
        const took = thoughtOf(msg.thinking_duration_ms, m.content);
        const mark = thoughtMarkOf(b);
        const near = words ? beside : {};
        const delta = words && !streamed.has(key) ? words : '';
        if (delta || !words || took.durationMs || mark.narration || near.besideWords) { beginFor(msg, out, at); out.push(wrap(msg, { type: 'reasoning', delta, at, ...took, ...mark, ...reply, ...near })); }
      } else if (b.type === 'tool_use') {
        beginFor(msg, out, at);
        lastText.delete(msg.parent_tool_use_id || '');
        const input = b.input && typeof b.input === 'object' ? b.input : {};
        work.call(b.id, b.name, input);
        toolNames.set(String(b.id), String(b.name));
        if (toolNames.size > 500) toolNames.delete(toolNames.keys().next().value);
        if (b.name === 'WebSearch') {
          searchInputs.set(String(b.id), input);
          if (searchInputs.size > 500) searchInputs.delete(searchInputs.keys().next().value);
        }
        if (msg.parent_tool_use_id) { subagentCalls.add(String(b.id)); if (subagentCalls.size > 500) subagentCalls.delete(subagentCalls.values().next().value); }
        else runs.call(b.id, b.name, typeof m.id === 'string' ? m.id : '');
        if (AGENT_TOOLS.has(b.name)) {
          const title = String(input.description || input.subagent_type || 'Subagent');
          subagents.set(b.id, { title });
          out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input, at, ...reply, ...beside });
          out.push({ type: 'subagent', childId: String(b.id), title, status: 'running', toolId: String(b.id) });
        } else out.push(wrap(msg, { type: 'toolCall', id: String(b.id), name: String(b.name), input, at, ...reply, ...beside }));
        if (b.name === PLAN_TOOL && !msg.parent_tool_use_id) { const plan = planOf(String(b.id), input, at); if (plan) out.push(plan); }
      }
    }
  };

  const onUser = (msg, out, at) => {
    const m = msg.message || {};
    const content = m.content;
    if (msg.isReplay) {
      const text = userText(content);
      /* A slash command you typed, which may load a skill (noteTyped()). */
      if (!msg.parent_tool_use_id && msg.isSynthetic !== true) noteTyped(msg, text, out, at);
      if (!text || text.startsWith(INTERRUPTED)) return;
      /* A local command's output, and a model change the program carried out for the chat page as if /model had been
         typed, are not messages of the user's (history.js leaves them out of a replay too). */
      if (msg.noCommandRan === true) return;
      /* One that comes while no turn runs is of a command the program was asked to run outside a message, such as the
         model a set_model request switched to: a line of its own, after which no result comes to end a turn. */
      if (LOCAL_OUTPUT.test(text)) {
        const run = msg.local_command_run && typeof msg.local_command_run === 'object' ? msg.local_command_run : {};
        const ev = /^\s*<local-command-caveat>/.test(text) || /^Compacted\b/.test(localText(text)) ? null
          : localCommandOf(text, { command: run.command, args: run.args, form: run.form, outcome: msg.local_command_outcome, plugin: run.plugin, id: msg.uuid, at });
        if (ev) out.push(ev);
        return;
      }
      /* The notice of a task that ended, which the program replays as it gives it to the model (one it took up while a
         turn runs, a subagent stopped in a turn at the turn's end): while no turn runs, one notice of it is shown, this
         one, unless the one made from its task_notification was sent already. */
      const origin = msg.origin && typeof msg.origin === 'object' ? msg.origin : {};
      /* An event from outside the conversation (syntheticOrigin()) begins a turn of its own, as no task's end. */
      if (syntheticOrigin(msg) === 'event') {
        begin(out, at, true, 'event');
        out.push({ type: 'userMessage', text, at, synthetic: true, origin: 'event', ...(msg.uuid ? { messageId: msg.uuid } : {}) });
        return;
      }
      if (origin.kind === 'task-notification' || /^\s*<task-notification>/.test(text)) {
        const taskId = (/<task-id>([^<]+)<\/task-id>/.exec(text) || [])[1] || '';
        const run = typeof origin.runId === 'string' ? origin.runId : '';
        /* One the program took up while a turn runs, after a call's result, is replayed where the model reads it, each
           notice of a task on its own (a monitor's events, then the end of its stream), and Claude Code's panel draws
           each as a line there (2.1.357): it is shown once by its message's id, whatever was sent of its task before. */
        const during = !!turn;
        if (during && typeof msg.uuid === 'string' && msg.uuid) {
          if (replayedNotices.has(msg.uuid)) return;
          replayedNotices.add(msg.uuid);
          if (replayedNotices.size > 200) replayedNotices.delete(replayedNotices.values().next().value);
        } else if (taskId && told.has(taskId)) return;
        /* The notice of a subagent's own task is the subagent's, not the conversation's. */
        if (msg.parent_tool_use_id || ownedBySubagent({ task_id: taskId, tool_use_id: (/<tool-use-id>([^<]+)<\/tool-use-id>/.exec(text) || [])[1] })) return;
        notices = notices.filter((n) => !((taskId && n.taskId === taskId) || (run && n.runId === run)));
        tell(taskId);
        begin(out, at, true, 'task-notification');
        /* A subagent's, as noteEnd() marks it, unless it came while a turn runs. */
        const agent = !during && ((tasks.get(taskId) || {}).type === 'local_agent' || /<summary>Agent "/.test(text));
        out.push({ type: 'userMessage', text, at, synthetic: true, origin: 'task-notification', ...(agent ? { noLine: true } : {}), ...(msg.uuid ? { messageId: msg.uuid } : {}) });
        return;
      }
      /* Another conversation's message, a subagent's or a subagent's report: it begins a turn of its own when none runs,
         and goes into the one that runs otherwise. */
      const kind = msg.isSynthetic || origin.kind === 'peer' ? syntheticOrigin(msg) : '';
      if (kind && typeof msg.uuid === 'string' && msg.uuid && heard.has(msg.uuid)) return;
      if (kind && typeof msg.uuid === 'string' && msg.uuid) { heard.add(msg.uuid); if (heard.size > 500) heard.delete(heard.values().next().value); }
      if (kind) {
        const ev = syntheticMessage(msg, kind, at, { title: (id) => (tasks.get(id) || {}).title || '', dir: claudeDir(), callOf: (id) => taskCalls.get(id) || '', peerOf });
        const sent = Date.parse(msg.timestamp || '');
        if (!turn && sent > 0 && (!opening || sent < opening)) opening = sent;
        begin(out, at, true, kind);
        out.push(ev);
        if (kind === 'subagent-report') handedBack(msg, out);
        return;
      }
      /* Its pastes as a replay of the transcript gives them: a long one as a Pasted text document (history.js). */
      const shown = pastesRestored(content);
      const words = addedFilesOf(userText(shown));
      const ev = { type: 'userMessage', text: words.words, at, messageId: msg.uuid || undefined };
      if (msg.isSynthetic || text.startsWith(NOTICE_HEAD)) ev.synthetic = true;
      /* The editor's file, the images, the documents and the files and selections added after the words of the message,
         as a replay of the transcript gives them. */
      const attached = [...ideContextOf(content), ...imageAttachmentsOf(content), ...documentAttachmentsOf(shown), ...words.added];
      if (attached.length) ev.attachments = attached;
      out.push(ev);
      return;
    }
    if (!Array.isArray(content)) return;
    const results = content.filter((b) => b && b.type === 'tool_result');
    /* The message the program adds after a Skill call's result, which gives the folder of the skill it loaded
       (skillFileOf): a toolSkill with its SKILL.md for the conversation's own call it follows, the one it names
       (sourceToolUseID, as its transcript record does) or else the earliest whose result came without one. */
    const skillFile = !results.length && !msg.parent_tool_use_id ? skillFileOf(content) : '';
    if (skillFile) {
      const named = typeof msg.sourceToolUseID === 'string' && skillsAwaited.includes(msg.sourceToolUseID) ? msg.sourceToolUseID : skillsAwaited[0];
      if (named) { skillsAwaited.splice(skillsAwaited.indexOf(named), 1); out.push({ type: 'toolSkill', id: named, file: skillFile, at }); }
      return;
    }
    if (results.length) noteWired(msg, { toolIds: results.map((b) => String(b.tool_use_id || '')).filter(Boolean) });
    /* tool_use_result is the program's own account of the call, given for a message that answers one call. */
    const meta = results.length === 1 && msg.tool_use_result && typeof msg.tool_use_result === 'object' ? msg.tool_use_result : null;
    /* Whether each refused call of the conversation's own ran (createCallRuns()), every result of the message taken
       before any is read, so that calls of one reply answered in one message see each other. */
    const ownIds = msg.parent_tool_use_id ? [] : results.map((b) => String(b.tool_use_id || ''));
    for (const b of msg.parent_tool_use_id ? [] : results) {
      const id = String(b.tool_use_id || '');
      if (b.is_error === true) runs.result(id, { text: resultText(b.content), entry: unansweredEntry(resultMetaOf(msg.tool_result_meta, id), msg) });
    }
    for (const b of results) {
      const id = String(b.tool_use_id || '');
      const ev = { type: 'toolResult', id, content: resultText(b.content), isError: b.is_error === true, at };
      Object.assign(ev, inBlocksOf(toolNames.get(id) || '', b.content));
      if (!msg.parent_tool_use_id && !ev.isError && toolNames.get(id) === 'Skill') {
        skillsAwaited.push(id);
        if (skillsAwaited.length > SKILLS_AWAITED) skillsAwaited.shift();
      }
      const entry = unansweredEntry(resultMetaOf(msg.tool_result_meta, id), msg);
      if (!msg.parent_tool_use_id) {
        const base = resultOutcome(ev.content, { isError: ev.isError, meta: results.length === 1 ? msg.tool_use_result : null, tool: toolNames.get(id) || '', entry });
        const ran = ev.isError ? ranOutcome(runs, id, toolNames.get(id) || '', entry, { live: true }) : null;
        const how = ran || base;
        if (how) Object.assign(ev, how);
        if (runs.tracked(id)) { ranSent.set(id, { base, tool: toolNames.get(id) || '', entry, sent: JSON.stringify(how) }); if (ranSent.size > 500) ranSent.delete(ranSent.keys().next().value); }
        Object.assign(ev, rowEndOf({ tool: toolNames.get(id) || '', text: ev.content, isError: ev.isError, entry, account: meta, decided: !!how }));
      }
      /* A failed call whose words are for the model rather than the person (forClaudeOf()). */
      /* What a WebSearch's result says beyond its words (web-search-hits.js): that the search failed though the result
         is not an error (its row is then drawn as failed), the pages its row lists, and the query the result's first
         line names. */
      const web = toolNames.get(id) === 'WebSearch'
        ? webSearchOf({ text: ev.content, meta, input: searchInputs.get(id), entries: msg.tool_result_meta, own: !msg.parent_tool_use_id, isError: ev.isError })
        : null;
      if (web && web.failed) ev.failed = true;
      /* For a subagent's call that did not end Done, the word its result details show (call-end.js). It is worked out
         with the program's account of the call, when the message answers only that call, and with whether the user
         said no to the call on the page. */
      if (msg.parent_tool_use_id) {
        const end = callEnd({ tool: toolNames.get(id) || '', text: ev.content, isError: ev.isError, entry, failed: ev.failed === true,
          account: results.length === 1 ? msg.tool_use_result : undefined, saidNo: runs.saidNo(id), unanswered: unansweredOf(msg) });
        if (end !== 'Done') ev.end = end;
      }
      const notes = forClaudeOf(entry, { tool: toolNames.get(id) || '', isError: ev.isError });
      if (notes) Object.assign(ev, notes);
      /* What a failed shell call's result holds for the model alone, which its row leaves out (forClaudePartsOf()). */
      const forModel = forClaudePartsOf(entry, { tool: toolNames.get(id) || '', isError: ev.isError });
      if (forModel) ev.forClaudeParts = forModel;
      /* Why a file tool turned the call down (failureOf()), which its row says in a sentence. */
      const why = failureOf(resultMetaOf(msg.tool_result_meta, id), ev.isError);
      if (why) Object.assign(ev, why);
      /* A call that ran with input other than its own, failed or not: a command the user changed before allowing it. */
      if (entry && entry.input_changed === true) ev.inputChanged = true;
      /* Whether a WebFetch call got the page (fetchedOf()), which its row says. */
      if (toolNames.get(id) === 'WebFetch' && !ev.isError) {
        const got = fetchedOf(ev.content, results.length === 1 ? msg.tool_use_result : null, msg.tool_result_meta);
        if (got !== null) ev.fetched = got;
      }
      /* The lines an Edit changed, numbered as in the file, for its row; a Write's whole text in their place where a
         plugin screened its result (edit-patch.js). */
      const patch = ev.isError ? null : patchOf(toolNames.get(id), meta, (resultMetaOf(msg.tool_result_meta, id) || {}).screened_by_plugin === true);
      if (patch) ev.display = { patch };
      /* A Write whose result tells no lines it added or removed, which its row counts by its lines alone. */
      else if (!ev.isError && results.length === 1 && uncountedWrite(toolNames.get(id), meta, patch)) ev.uncounted = true;
      /* The lines a Read gave, for the words at the end of its row (readLinesOf()). */
      const lines = readLinesOf(toolNames.get(id), ev.content, meta, ev.isError);
      if (lines) ev.display = { ...ev.display, lines };
      /* What a Grep or a Glob found, for the words at the end of its row (search-count.js), or for a WebSearch the
         pages it found and its query. */
      const search = web ? web.search : searchCountOf(toolNames.get(id), ev.content, meta, ev.isError);
      if (search) ev.display = { ...ev.display, search };
      if (web && web.query) ev.display = { ...ev.display, query: web.query };
      /* When the job a CronCreate scheduled runs next, for the line under its row (background.js nextRunOf()). */
      const next = nextRunOf(toolNames.get(id), meta, ev.isError);
      if (next) ev.display = { ...ev.display, ...next };
      if (subagents.has(id) && !msg.parent_tool_use_id) {
        out.push(ev);
        const async = !!meta && (meta.isAsync === true || meta.status === 'async_launched');
        if (b.is_error !== true && (async || work.isBackground(id))) subagents.get(id).background = true;
        else {
          /* A subagent the turn waited for that was stopped (stop_task) ends stopped, with its task's summary, though
             the program gives its call an error for a result. A subagent whose Agent call the user declined, or whose
             Agent call was cut short (agentStopped()), ends stopped too, as the Claude Code panel's agent map counts
             it. */
          const how = work.endOf(id);
          const stopped = !!how && how.outcome === 'stopped';
          const status = stopped || (b.is_error === true && agentStopped(ev.content)) ? 'stopped' : b.is_error === true ? 'failed' : 'done';
          const done = { type: 'subagent', childId: id, title: subagents.get(id).title, status, toolId: id };
          if (stopped) done.summary = how.summary || subagents.get(id).title;
          /* One that finished ends with its report: the call's result, else a report it handed back as a message. */
          const report = status === 'done' ? callReport(meta, ev.content) || subagents.get(id).report || '' : '';
          if (report) done.summary = report;
          /* No end line goes into the conversation. When the turn waited for a subagent, the program reports its end
             to the model only in the call's result, and Claude Code's panel draws a task's end line only for a notice
             the program gives the model, such as the one for a subagent in the background. */
          out.push(done);
          forget(id, status, done);
        }
      } else out.push(wrap(msg, ev));
      take(work.result(id, { meta, text: ev.content, isError: ev.isError }), out);
    }
    /* For each earlier call of the same reply whose end these results change (a call of its reply that ran, or one that
       came first), a toolEnd with the outcome it has now. */
    const rechecked = new Set(ownIds);
    for (const id of ownIds) {
      for (const other of runs.siblings(id)) {
        const was = !rechecked.has(other) && ranSent.get(other);
        if (!was) continue;
        rechecked.add(other);
        const now = ranOutcome(runs, other, was.tool, was.entry, { live: true }) || was.base;
        if (!now || JSON.stringify(now) === was.sent) continue;
        was.sent = JSON.stringify(now);
        out.push({ type: 'toolEnd', id: other, ...now, at });
      }
    }
  };

  /* The events of background.js, with a subagent's end as a `subagent` event of the call that started it; `report`,
     when given, is the summary of the subagent that ended, else the report it handed back as a message. */
  const take = (evs, out, report = '') => {
    for (const ev of evs) {
      if (ev.type !== 'subagentEnd') { out.push(ev); continue; }
      const sub = subagents.get(ev.toolId);
      const done = { type: 'subagent', childId: ev.toolId, title: (sub && sub.title) || ev.title || 'Subagent', status: ev.status, toolId: ev.toolId };
      const said = report || (sub && ev.status === 'done' && sub.report) || ev.summary;
      if (said) done.summary = said;
      if (ev.status === 'failed' && ev.summary) done.error = ev.summary;
      forget(ev.toolId, ev.status, done);
      out.push(done);
    }
  };

  /* A `pending` event when the list differs from the one sent last; an empty one is not sent before any other. */
  const notePending = (out) => {
    const items = work.pending();
    const key = JSON.stringify(items);
    if (key === pendingKey || (pendingKey === null && !items.length)) return;
    pendingKey = key;
    out.push({ type: 'pending', items });
  };

  const onResult = (msg, out, at, aside = false) => {
    /* The program took up something it answers with nothing, such as the notice of a subagent whose report came as a
       message: no turn, and that notice comes on its own. One that comes before the program started on the message of
       the turn that runs (`aside`, feed()) leaves that turn running. */
    if ((!turn || aside) && msg.num_turns === 0 && msg.subtype === 'success' && msg.is_error !== true) {
      if (typeof msg.total_cost_usd === 'number') state.costSoFar = num(msg.total_cost_usd);
      opening = 0;
      const run = msg.origin && typeof msg.origin === 'object' ? String(msg.origin.runId || '') : '';
      const mine = run ? notices.filter((n) => n.runId === run) : [];
      const first = mine[0] || notices.find((n) => !n.during) || notices[0];
      if (first) flushNotices(out, (n) => n === first);
      unhide(out);
      return;
    }
    /* The result of a turn the program ran of its own before it started on the message of the turn that runs: that
       turn goes on, and the result that ends it counts what both cost, from the cost so far as it stood before. */
    if (aside) {
      unhide(out);
      letGo(out);
      callKey = '';
      streamed.clear();
      started.clear();
      return;
    }
    begin(out, at, true);
    unhide(out);
    const usage = msg.modelUsage && typeof msg.modelUsage === 'object' ? msg.modelUsage : {};
    const mine = usage[state.model] || Object.values(usage)[0];
    if (mine && num(mine.contextWindow)) state.contextWindow = num(mine.contextWindow);
    const total = num(msg.total_cost_usd);
    const cost = state.costSoFar === null || total < state.costSoFar ? total : total - state.costSoFar;
    state.costSoFar = total;
    const aborted = turn.interrupted || /^aborted/.test(String(msg.terminal_reason || ''));
    let reason, error;
    if (aborted) reason = 'aborted';
    else if (msg.is_error || msg.subtype !== 'success') {
      reason = 'error';
      const said = (Array.isArray(msg.errors) && msg.errors.length) || (typeof msg.result === 'string' && msg.result);
      error = errorOf(said || !failure ? msg : { ...msg, result: failure.text }, failure ? failure.call : '');
    } else reason = STOP[msg.stop_reason] || 'endTurn';
    /* The words of a failed call are the error of a turn that ends in one, and a reply of any other. */
    if (reason === 'error') failure = null; else letGo(out);
    out.push({ type: 'usage', ...usageOf(msg.usage || {}), contextUsed: lastContext, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}), costUsd: cost, ...(callModel ? { model: callModel } : {}) });
    const ev = { type: 'turnEnd', turnId: turn.id, reason, at };
    if (error) ev.error = error;
    out.push(ev);
    turn = null;
    opening = 0;
    callKey = '';
    streamed.clear();
    started.clear();
    /* What came during the turn and its calls did not take up waits for the next turn, as one that came between turns. */
    for (const n of notices) n.during = '';
  };

  /* A task_notification of a task that ran in the background (or one not seen starting): the program tells the model
     of its end, and a notice waits for it to do so. None for a subagent's own task (ownedBySubagent()). The notice is
     marked noLine. While the conversation runs, Claude Code's panel draws no end line and no subagent report for it,
     because the program's output has no message for the notice of a task it ran in the background that it takes up
     while no turn runs (2.1.351 to 2.1.357: a subagent, a command, a monitor). The row of the call that started the
     task says it ended. One it takes up while a turn runs it also replays, and that replay is the line (onUser). */
  const noteEnd = (msg, at) => {
    const task = tasks.get(msg.task_id);
    const toolId = typeof msg.tool_use_id === 'string' ? msg.tool_use_id : '';
    if (task && !task.background && !work.isBackground(toolId)) return;
    if (ownedBySubagent(msg)) return;
    const ev = { type: 'userMessage', text: noticeText(msg, task), at, synthetic: true, origin: 'task-notification', noLine: true };
    notices.push({ ev, during: turn ? turn.id : '', runId: typeof msg.run_id === 'string' ? msg.run_id : '', taskId: String(msg.task_id || '') });
    if (notices.length > 100) notices.shift();
  };

  /*
   * The program starts on something it was sent or scheduled. A scheduled prompt that fires (`wakeup_source`) begins a
   * turn of its own, with the prompt the program does not repeat here as its message. Its words are those of the record
   * the program writes to the transcript when it starts on the prompt (firedRecord()), as the Claude Code panel's are;
   * until the transcript holds it, those of the call that scheduled it, when this process saw it (firedPrompt()), and
   * once it does, the userMessage again under the command's id (refill()).
   */
  const onStarted = (msg, out, at) => {
    if (!turn && !opening) opening = at;
    if (typeof msg.wakeup_source !== 'string') return;
    const scheduled = (l) => (Array.isArray(l) ? l : []).filter((p) => p && SCHEDULED_KINDS.has(p.kind));
    /* The list as last worked out: working it out again here would move a recurring prompt's time on before it fired. */
    let before = [];
    try { before = scheduled(JSON.parse(pendingKey || '[]')); } catch (_) { before = []; }
    work.fired(msg.wakeup_source);
    const prompt = firedPrompt(msg.wakeup_source, before, scheduled(work.pending()));
    begin(out, at, true, 'scheduled');
    const ev = { type: 'userMessage', text: prompt, at, synthetic: true, origin: 'scheduled', wakeup: msg.wakeup_source };
    if (typeof msg.command_uuid === 'string' && msg.command_uuid) ev.messageId = msg.command_uuid;
    const file = ownTranscript();
    let size = -1;
    try { size = file ? fs.statSync(file).size : -1; } catch (_) { size = -1; }
    const p = { ev, from: Math.max(0, size), tries: 1, size: -1 };
    const rec = size >= 0 ? firedRecord(file, p) : null;
    if (rec) {
      ev.text = tookFired(rec);
      if (!ev.messageId && typeof rec.uuid === 'string' && rec.uuid) ev.messageId = rec.uuid;
    } else if (ev.messageId && file) unread.push({ ...p, size: size >= 0 ? size : -1 });
    if (unread.length > 20) unread.shift();
    out.push(ev);
  };

  /* The permission mode the program says it runs in, as a `permissionMode` event when it changes; the conversation
     takes it in and does not pass it on. */
  const noteMode = (m, out) => {
    if (typeof m !== 'string' || !m || m === state.permissionMode) return;
    state.permissionMode = m;
    out.push({ type: 'permissionMode', mode: m });
  };

  /* Adds the scheduled prompts in `list` to `prompts` as `cron` entries: a prompt the program fires may be one. */
  const knowPrompts = (list) => {
    for (const j of Array.isArray(list) ? list : []) {
      if (j && typeof j.prompt === 'string' && j.prompt && !prompts.some((p) => p.kind === 'cron' && p.prompt === j.prompt)) prompts.push({ kind: 'cron', prompt: j.prompt, label: promptLine(j.prompt) });
    }
    if (prompts.length > 50) prompts.splice(0, prompts.length - 50);
  };
  /* Once for each program (processEnded() resets it), the prompts that program takes up again as it starts: the
     durable prompts of the project's file, and the prompts of its session. The session's come from `listed`
     (programStarted()), or else from the transcript (sessionJobsIn()), read from `at`, the record the program resumed
     from (--resume-session-at). */
  const seed = (cwd, sessionId, at = '', listed = null) => {
    if (seeded || !cwd || !sessionId || typeof durable !== 'function') return;
    seeded = true;
    let list = [];
    try { list = durable(cwd, sessionId) || []; work.scheduled(list); } catch (_) { /* none read */ }
    let resumed = Array.isArray(listed) ? listed : null;
    if (resumed) work.listed(resumed);
    else {
      try { const file = String(transcript(sessionId) || ''); resumed = file ? sessionJobsIn(file, { at }) : null; work.resumed(resumed); } catch (_) { /* none read */ }
    }
    knowPrompts([...(Array.isArray(list) ? list : []), ...(resumed || [])]);
  };

  const onSystem = (msg, out, at) => {
    const s = msg.subtype;
    if (s === 'init' || s === 'status') noteMode(msg.permissionMode, out);
    /* The program's running count of the tokens the thinking block it streams has used. */
    if (s === 'thinking_tokens' && typeof msg.parent_tool_use_id !== 'string' && typeof msg.estimated_tokens === 'number') {
      counted = true;
      estimateIs(out, msg.estimated_tokens);
      return;
    }
    if (s === 'status' && msg.status === 'requesting') saysRequesting = true;
    if (!turn && !opening && (s === 'init' || (s === 'status' && msg.status === 'requesting'))) opening = at;
    if (s === 'init') {
      if (typeof msg.session_id === 'string') state.sessionId = msg.session_id;
      if (typeof msg.model === 'string') { state.model = msg.model; switched = ''; }
      if (Array.isArray(msg.tools)) state.tools = msg.tools.slice();
      if (typeof msg.cwd === 'string') state.cwd = msg.cwd;
      if (Array.isArray(msg.skills)) skillNames = new Set(msg.skills.filter((n) => typeof n === 'string' && n));
      seed(state.cwd, state.sessionId);
    } else if (s === 'task_started' || s === 'task_updated' || s === 'task_notification' || s === 'background_tasks_changed') {
      /* A command or a subagent that has run in the foreground for a few seconds becomes a task the program can move
         to the background (the conversation's runInBackground()). */
      if (s === 'task_started' && msg.is_backgrounded === false && msg.skip_transcript !== true && MOVABLE.has(msg.task_type)
        && typeof msg.tool_use_id === 'string' && msg.tool_use_id) out.push({ type: 'foreground', toolId: msg.tool_use_id, at });
      if (s === 'task_started' && typeof msg.task_id === 'string') {
        const was = tasks.get(msg.task_id) || {};
        tasks.set(msg.task_id, { title: String(msg.description || was.title || ''), type: String(msg.task_type || was.type || ''), background: msg.is_backgrounded === true || !!was.background,
          owned: msg.owned_by_subagent === true || (typeof msg.parent_task_id === 'string' && !!msg.parent_task_id) || !!was.owned });
        if (tasks.size > 200) tasks.delete(tasks.keys().next().value);
        if (typeof msg.tool_use_id === 'string' && msg.tool_use_id) { taskCalls.set(msg.task_id, msg.tool_use_id); if (taskCalls.size > 200) taskCalls.delete(taskCalls.keys().next().value); }
      }
      if (s === 'task_updated' && typeof msg.task_id === 'string' && msg.patch && msg.patch.is_backgrounded === true && tasks.has(msg.task_id)) tasks.get(msg.task_id).background = true;
      if (s === 'task_notification' && typeof msg.task_id === 'string') noteEnd(msg, at);
      /* A subagent that handed back its report: the report, not the note that it came as a message, is its summary. */
      const report = s === 'task_notification' && msg.handback_report && typeof msg.handback_report.text === 'string' ? msg.handback_report.text : '';
      take(work.system(msg), out, report);
      /* A background subagent that handed back while a command of its own still runs has not finished: its notice says
         that it waits on that work, as the program's transcript words it. */
      const last = s === 'task_notification' ? notices[notices.length - 1] : null;
      if (last && last.taskId === String(msg.task_id || '') && work.parked(msg.tool_use_id)) last.ev.text = noticeText(msg, tasks.get(msg.task_id), true);
    } else if (s === 'peer_message_hold') {
      /* A message from another session the program holds for the user's review: an event for its card, and the line
         Claude Code's panel shows. */
      const ev = heldMessageOf(msg, at);
      const line = heldLineOf(ev, heldShown, at);
      if (ev) out.push(ev);
      if (line) out.push(line);
    } else if (s === 'commands_changed' && Array.isArray(msg.commands)) {
      out.push({ type: 'commands', commands: commandsOf(msg.commands) });
    } else if (s === 'model_refusal_fallback') {
      /* The model refused and the program runs the turn again on a fallback model, as Claude Code's panel shows it:
         what it took back leaves the page (`retracted`), the program's words stay as a warning line in the turn, and
         the band over the message box names the model that answers now (a refusalFallback event). */
      const r = notes.refusalOf(msg);
      if (!r) return;
      const gone = retractedOf(r.retracted);
      if (gone.replyIds.length || gone.toolIds.length) out.push({ type: 'retracted', ...gone, at });
      const words = r.content.trim();
      if (words) out.push({ type: 'other', kind: 'localCommand', id: `refusal-fallback:${r.id || at}`, title: words, text: words, status: 'done', level: 'warning', at });
      out.push({ type: 'refusalFallback', ...r, at });
    } else if (s === 'status' && msg.status === 'compacting') {
      out.push({ type: 'compaction', status: 'running', at });
    } else if (s === 'status' && msg.compact_result === 'failed' && typeof msg.compact_error === 'string' && msg.compact_error.trim()) {
      refusedCompaction = msg.compact_error.trim();
    } else if (s === 'compact_boundary') {
      /* It waits for its summary (feed()), at the time the compaction ended. */
      compacted = { type: 'compaction', status: 'completed', id: msg.uuid || undefined, ...compactionFields(msg.compact_metadata), at };
    } else if (s === 'api_retry') {
      const ev = { type: 'retry', attempt: num(msg.attempt), at };
      if (num(msg.retry_delay_ms)) ev.waitMs = num(msg.retry_delay_ms);
      if (msg.error_status || msg.error) ev.error = errorOf({ api_error_status: msg.error_status, result: typeof msg.error === 'string' ? msg.error : '' });
      if (num(msg.max_retries) > 0) ev.maxAttempts = num(msg.max_retries);
      const reason = retryReason(msg);
      if (reason) ev.reason = reason;
      if (saysRequesting) ev.hears = true;
      out.push(ev);
    } else if (s === 'informational' && typeof msg.content === 'string' && msg.content) {
      const blocked = promptBlockedOf(msg.content, msg.prompt_submit_outcome, { id: msg.uuid, at });
      if (blocked) { begin(out, at, true); out.push(blocked); return; }
      const ev = { type: 'notice', level: msg.level === 'warning' || msg.level === 'error' ? msg.level : 'info', text: msg.content, at };
      const line = noticeLine(msg, { at });
      if (line) {
        ev.line = line;
        if (restrictionAt(msg) === 'start') ev.onStart = true;
        if (SHOWN_TAGS.has(msg.tag)) ev.anytime = true;
      }
      out.push(ev);
    }
  };

  return {
    state,
    /* The program's sign-in command in the state last sent to the page (program-notes.js authStatusOf()). */
    authStatus: () => auth,
    /* When the program said it started on something of its own while no turn runs (a message it took up, the notice of
       work that ended, a scheduled prompt), and has shown nothing of it yet: its turnStart comes with its first
       content. 0 when it has said no such thing, or while a turn runs. */
    opening: () => (turn ? 0 : opening),
    /* Sets the id of a turn the conversation began with a message, or '' when none runs. */
    startTurn(turnId) { turn = { id: turnId, interrupted: false }; opening = 0; callKey = ''; callModel = ''; lastText.clear(); failure = null; hidden = null; },
    /* What the turn that runs still owes before it ends without its result (a turn the program stopped in): the end of
       a thinking block's estimate (hidden), and the reply held back for a failed call (failure). */
    endingTurn() { const out = []; unhide(out); letGo(out); return out; },
    /* Marks the turn as stopped from here, so that its end is reported as aborted whatever the program says. */
    interrupted() { if (turn) turn.interrupted = true; },
    /* The user said no to call `toolId` on the page, without words, before its result came: the panel counts its
       refusal the user's own, and those of the calls of its reply cancelled with it (call-end.js createCallRuns()). */
    declinedHere(toolId) { runs.declined(toolId); },
    get stopped() { return !!turn && turn.interrupted; },
    /* A conversation host took the program on and read its output again (conversation.js takeOver()): the turn that
       runs is the one the host before it named `turnId` ('' for none), marked stopped as that host had it. What the
       messages read again told of the turn is kept. */
    resumeTurn(turnId, stopped = false) {
      if (!turnId) { turn = null; return; }
      if (turn) turn.id = turnId;
      else { turn = { id: turnId, interrupted: false }; opening = 0; callKey = ''; callModel = ''; lastText.clear(); failure = null; hidden = null; }
      if (stopped) turn.interrupted = true;
    },
    /* The program runs `model` from its next turn on (a set_model request, a /model message): a turn it begins before
       that turn's init names it, as a turn on that model; a turn that runs keeps its own. */
    switchedTo(model) { switched = typeof model === 'string' ? model : ''; },
    get turnId() { return turn ? turn.id : ''; },
    /* The session's cost so far as the program counts it (its get_usage answer's total_cost_usd), read during turn
       `turnId`: what the turn has cost since the count taken last, as a usage event with no tokens and no model, since
       it is no reply of its own, which the result that ends the turn then leaves out. Nothing when that turn no longer
       runs or nothing was added; a count below the one taken last is an older reading, since the program's count only
       grows. */
    costReport(total, turnId) {
      if (!turn || turn.id !== turnId || typeof total !== 'number' || !Number.isFinite(total) || total < 0) return [];
      const added = state.costSoFar === null ? total : total - state.costSoFar;
      if (!(added > 0)) return [];
      state.costSoFar = total;
      return [{ type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: lastContext,
        ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}), costUsd: added }];
    },
    /* `aside`: a result is of something the program did of its own before it started on the message of the turn that
       runs, which the conversation knows by the messages it sent (onResult()). */
    feed(msg, { aside = false } = {}) {
      const out = [];
      if (!msg || typeof msg !== 'object') return out;
      const at = timeOf(msg, now);
      /* The next message the program expects the user to type (prompt suggestions, conversation.js): no turn's, and not
         the message a compaction that ended waits for. '' takes back the one given before. */
      if (msg.type === 'prompt_suggestion') {
        out.push({ type: 'promptSuggestion', suggestion: typeof msg.suggestion === 'string' ? msg.suggestion : '', at });
        return out;
      }
      /* A compaction that ended goes with the message after it: its summary, which shows nowhere else, or anything
         else, which it goes before without one. */
      if (compacted) {
        const ev = compacted;
        const summary = compactSummaryOf(msg);
        compacted = null;
        if (summary) ev.summary = summary;
        out.push(ev);
        if (summary !== null) return out;
      }
      if (failure && goesOn(msg)) letGo(out);
      /* What the program says beside the conversation (program-notes.js): the sign-in command it runs, the plan's
         usage windows, and the notices of its queue that Claude Code's panel acts on. None of it is the message a
         compaction waits for, nor ends a reply. */
      if (msg.type === 'auth_status') { noteAuth(msg, out); return out; }
      if (msg.type === 'rate_limit_event') {
        const r = notes.rateLimitOf(msg);
        if (r) out.push({ type: 'rateLimit', ...r, at });
        return out;
      }
      if (msg.type === 'system' && msg.subtype === 'notification') {
        const n = notes.noticeOf(msg);
        if (n) out.push({ type: 'programNotice', ...n, at });
        return out;
      }
      if (msg.type === 'stream_event') {
        onStream(msg, out, at);
        const u = msg.event && msg.event.type === 'message_delta' && !msg.parent_tool_use_id && msg.event.usage;
        if (u) lastContext = usageOf(mergedUsage(`${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`, u)).contextUsed;
        return out;
      }
      const changed = subagentData.see(msg, at);
      if (msg.type === 'assistant') onAssistant(msg, out, at);
      else if (msg.type === 'user') onUser(msg, out, at);
      else if (msg.type === 'result') onResult(msg, out, at, aside === true);
      else if (msg.type === 'system') onSystem(msg, out, at);
      else if (msg.type === 'command_lifecycle' && msg.state === 'started') onStarted(msg, out, at);
      if (msg.type !== 'command_lifecycle') { refillAll(out, msg.type === 'result' && aside !== true); typedAgain(out, at, msg.type === 'result' && aside !== true); }
      noteSubagents(out, changed, at);
      notePending(out);
      return out;
    },
    /* Reads the records of the `claude --bg` sessions again and works out when scheduled prompts are due; the events of
       what changed. */
    check() {
      const out = [];
      take(work.check(), out);
      noteSubagents(out);
      notePending(out);
      return out;
    },
    /* Whether check() can still learn something from the records of `claude --bg` sessions. */
    watching: () => work.watching(),
    /* What stopping item `id` stops: background.js stoppable(), for stop.js. */
    stoppable: (id) => work.stoppable(id),
    /* The program of conversation `sessionId` in folder `cwd` has started and answered initialize. It took up the
       durable prompts of the project's file then, and those of its session it took up again, and holds its
       scheduler lock, though it says so in its init message
       only once a turn begins (a program resumed for a page that opens the conversation, or by a conversation host
       that starts again, may run none for a long time). The conversation sends its pending list next (pendingNow()).
       `at` is the record it was started at (--resume-session-at), '' for none; `listed` the prompts of its session its
       answer to initialize lists (background.js listedJobs()), null when it lists none in a form known here, the
       transcript being read then. A turn that began before the answer was read may have read the transcript already
       for its init message; `listed` is taken all the same. */
    programStarted(sessionId, cwd, { at = '', listed = null } = {}) {
      const first = !seeded;
      seed(String(cwd || ''), String(sessionId || ''), String(at || ''), listed);
      if (!first && seeded && Array.isArray(listed)) { work.listed(listed); knowPrompts(listed); }
    },
    /* The program has exited: what ran in its process ended with it, and its wake-up; the prompts it scheduled with
       CronCreate stay, those of its session only not delivered until the next program, which takes them up again as it
       starts (background.js ended(); programStarted()). */
    processEnded() {
      const out = [];
      /* A sign-in command still running ended with the program, as Claude Code's host takes the panel's box away. */
      if (auth.state === 'running') { auth = notes.NO_AUTH; out.push({ type: 'authStatus', ...auth }); }
      unhide(out);
      letGo(out);
      if (compacted) { out.push(compacted); compacted = null; }
      seeded = false;
      take(work.ended(), out);
      for (const [id, sub] of [...subagents]) if (sub.background) { out.push({ type: 'subagent', childId: id, title: sub.title, status: 'stopped', toolId: id }); subagents.delete(id); }
      /* The notices it did not take up were never given to the model. */
      notices = [];
      unread = [];
      typedAwaited = [];
      opening = 0;
      noteSubagents(out);
      notePending(out);
      return out;
    },
    /* The background work that was still running when the program last exited, which ended with it (background.js
       stopped()): [{ id, type, description, command }]. */
    stoppedWork: () => work.stopped(),
    /* The prompts of the conversation's session found in its transcript (background.js sessionJobsOf()), read while
       no program runs the conversation: they wait for the next program (programStarted()). The `pending` event when
       the list changes; nothing for a transcript not read. */
    untilNext(list) {
      const out = [];
      if (!Array.isArray(list)) return out;
      work.resumed(list);
      notePending(out);
      return out;
    },
    /* What the conversation waits for now, as a `pending` event, taken as sent. */
    pendingNow() {
      const items = work.pending();
      pendingKey = JSON.stringify(items);
      return { type: 'pending', items };
    },
  };
}

/* The program's commands: each one's name and description, the shorter words it gives for its line in the command menu
   (`menuDescription`), which Claude Code's panel shows there in place of the description, and the other names it takes
   (`aliases`, as /usage takes cost) when the program gives them, which the panel matches what is typed after "/"
   against too. A built-in
   command whose name starts with "__" is the program's own and is left out, as Claude Code's panel lists none of them. */
function commandsOf(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .filter((c) => !(c.builtin === true && c.name.startsWith('__')))
    .map((c) => {
      const aliases = Array.isArray(c.aliases) ? c.aliases.filter((a) => typeof a === 'string' && a) : [];
      const menuDescription = typeof c.menuDescription === 'string' ? c.menuDescription.trim() : '';
      return { name: c.name, description: String(c.description || ''), ...(menuDescription ? { menuDescription } : {}), ...(aliases.length ? { aliases } : {}) };
    });
}

module.exports = { PROVIDER, NOTICE_HEAD, PROGRAM_WORDS, PLAN_TOOL, createMapper, permissionOf, offersAllowSession, grantOffer, grantOf, allowSessionOf, errorOf, commandsOf, resultText, userText, usageOf, syntheticOrigin, syntheticMessage, queuedUserOf, noticeText, peerSession,
  resultOutcome, planOf, localCommandOf, renamedTo, promptBlockedOf, noticeLine, restrictionAt, compactionFields, ideContextOf, selectionSaid, fetchedOf, requestOf, questionOf, heldMessageOf, heldLineOf,
  thoughtOf, thoughtMarkOf, besideWordsOf, failedCall, PLACES, PLACE_HINTS, forClaudeOf, forClaudePartsOf, inBlocksOf, resultMetaOf, transcriptResultMeta, fileRefusalOf, failureOf, refusedByOf, retryReason,
  rowEndOf, unansweredEntry, ranOutcome, skillFileOf, skillLoadOf, commandNameOf, SKILL_BASE };
